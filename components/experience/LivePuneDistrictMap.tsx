'use client';

import React, { useEffect, useRef, useState, useImperativeHandle, forwardRef, useCallback, useMemo } from 'react';
import * as maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import Pune3DTerrainModel, { Pune3DTerrainHandle } from './Pune3DTerrainModel';

// Ensure MapLibre Web Worker loads from local public directory with correct module/script MIME
if (typeof window !== 'undefined') {
  try {
    maplibregl.setWorkerUrl(`${window.location.origin}/maplibre-gl-worker.js`);
  } catch {
    maplibregl.setWorkerUrl('/maplibre-gl-worker.js');
  }
}

import { getAllPlaces } from '@/lib/experience/selectors';
import { ExperiencePlace } from '@/lib/experience/types';
import {
  resolvePlaceCategory,
  CATEGORY_CONFIGS,
  generateCategoryPinSvg,
  DestinationCategoryKey,
} from './CategoryPinIcons';
import {
  getPuneDistrictBoundaryGeoJson,
  getPuneTalukasGeoJson,
  getPuneTalukaCentroidsGeoJson,
  getPuneRiversGeoJson,
  getPuneHighwaysGeoJson,
  getPuneRailwaysGeoJson,
  getPuneForestReservesGeoJson,
  getPuneMountainRangesGeoJson,
  getPuneBridgesGeoJson,
  PUNE_TALUKAS,
  formatCoordinatesDD,
  calculateDistanceKm,
  getTalukaOrRegion,
  getElevationEstimate,
  MapStyleKey,
} from '@/lib/experience/puneDistrictData';
import { MapLayerState, TimeOfDayKey } from './DistrictMapControls';
import { CameraModeKey } from './GameHUD';
import { ambientAudio } from '@/lib/experience/ambientAudio';
import { createAccuracyCircleGeoJson } from '@/lib/experience/navigationEngine';

export interface DistrictMapHandle {
  flyToPlace: (place: ExperiencePlace) => void;
  flyToCoordinates: (lat: number, lng: number, zoom?: number, pitch?: number, bearing?: number) => void;
  flyToTaluka: (talukaId: string) => void;
  resetDistrictView: () => void;
  zoomIn: () => void;
  zoomOut: () => void;
  toggleTilt: () => void;
  setStyle: (style: MapStyleKey) => void;
  locateUser: () => void;
  setDrivingRoute: (start: [number, number], end: [number, number]) => void;
  clearDrivingRoute: () => void;
  setStoryTrailLine: (coords: [number, number][]) => void;
  clearStoryTrailLine: () => void;
  setCustomRouteLine?: (coords: [number, number][]) => void;
  clearCustomRouteLine?: () => void;
  playIntroFlyIn: () => void;
  orbitAroundTarget?: (lat: number, lng: number) => void;
  toggleAmbientDrift?: () => boolean;
  toggleFullscreen?: () => void;
  rotateLeft?: () => void;
  rotateRight?: () => void;
  pitchUp?: () => void;
  pitchDown?: () => void;
  resetNorth?: () => void;
  setGtaWaypointRoute?: (startOrCoords: [number, number] | [number, number][], endOrIsReal?: [number, number] | boolean, isRealParam?: boolean) => void;
  clearGtaWaypointRoute?: () => void;
  fitRouteBounds?: (coords: [number, number][]) => void;
  setUserGpsLocation?: (pos: { latitude: number; longitude: number; accuracyMeters?: number; heading?: number } | null) => void;
  getUserGpsLocation?: () => { latitude: number; longitude: number; accuracyMeters?: number } | null;
  setWaypointBeacon?: (place: ExperiencePlace | null) => void;
  setCameraMode?: (mode: CameraModeKey, targetPlace?: ExperiencePlace | null) => void;
  getExplorerPosition?: () => [number, number];
  setExplorerPosition?: (lng: number, lat: number) => void;
  teleportExplorerToPlace?: (place: ExperiencePlace) => void;
  // AAA Cinematic Camera Methods
  playDistrictIntro?: (onComplete?: () => void) => void;
  playCityFlyover?: (onComplete?: () => void) => void;
  playDestinationArrival?: (place: ExperiencePlace, onComplete?: () => void) => void;
  playMissionIntro?: (stops: ExperiencePlace[], onComplete?: () => void) => void;
  playMissionCompletion?: (stops: ExperiencePlace[], onComplete?: () => void) => void;
  stopCinematicSequence?: () => void;
  isCinematicActive?: () => boolean;
}

interface LivePuneDistrictMapProps {
  currentStyle: MapStyleKey;
  layerState: MapLayerState;
  timeOfDay?: TimeOfDayKey;
  selectedPlace: ExperiencePlace | null;
  selectedCategory: string;
  selectedTaluka: string;
  searchQuery: string;
  visitedPlaceSlugs?: string[];
  onPlaceSelect: (place: ExperiencePlace) => void;
  onTalukaSelect?: (talukaId: string) => void;
  onTalukaHover?: (info: { talukaId: string; x: number; y: number } | null) => void;
  onCursorMove: (lat: number, lng: number) => void;
  onCameraChange: (pitch: number, bearing: number) => void;
  onCameraUpdate?: (state: {
    centerLat: number;
    centerLng: number;
    bearing: number;
    pitch: number;
    zoom: number;
  }) => void;
  onCinematicStateChange?: (active: boolean) => void;
  is3d?: boolean;
  lang?: string;
}

// Full district bounds for extent fitting
const PUNE_DISTRICT_BOUNDS: [[number, number], [number, number]] = [
  [73.20, 18.02], // Southwest: Bhor / Velhe / Mahad border
  [75.05, 19.38], // Northeast: Junnar / Shirur / Indapur border
];

const DEFAULT_CENTER: [number, number] = [73.8567, 18.5204];
const DEFAULT_ZOOM = 10.0;
const DEFAULT_PITCH = 60;
const DEFAULT_BEARING = -20;

// Flagship destination slugs that get prominent badge labels at overview zoom
const FLAGSHIP_SLUGS = [
  'shaniwar-wada',
  'sinhagad-fort',
  'rajgad-fort',
  'shivneri-fort',
  'tiger-point-lonavala',
  'shreemant-dagdusheth-halwai-ganpati',
  'aga-khan-palace',
  'bhimashankar-temple',
  'karla-caves',
  'khadakwasla-dam',
];

// Standalone 3D Pune District Architectural Model Style (Zero external world map tiles, lag-free)
const PUNE_3D_MODEL_STYLE: maplibregl.StyleSpecification = {
  version: 8,
  glyphs: 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf',
  sources: {},
  layers: [
    {
      id: 'studio-background',
      type: 'background',
      paint: {
        'background-color': '#060a14',
      },
    },
  ],
};

// Real Satellite Hybrid Style
const SATELLITE_HYBRID_STYLE: maplibregl.StyleSpecification = {
  version: 8,
  glyphs: 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf',
  sources: {
    'esri-satellite': {
      type: 'raster',
      tiles: ['https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'],
      tileSize: 256,
      attribution: '© Esri, Maxar, Earthstar Geographics, USDA FSA, USGS, Aerogrid, IGN, IGP',
      maxzoom: 19,
    },
    'esri-reference': {
      type: 'raster',
      tiles: ['https://services.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}'],
      tileSize: 256,
      maxzoom: 19,
    },
  },
  layers: [
    {
      id: 'esri-satellite-layer',
      type: 'raster',
      source: 'esri-satellite',
      minzoom: 0,
      maxzoom: 20,
    },
    {
      id: 'esri-reference-layer',
      type: 'raster',
      source: 'esri-reference',
      minzoom: 0,
      maxzoom: 20,
    },
  ],
};

// Real Topographic Terrain Style
const TOPO_TERRAIN_STYLE: maplibregl.StyleSpecification = {
  version: 8,
  sources: {
    'esri-topo': {
      type: 'raster',
      tiles: ['https://server.arcgisonline.com/ArcGIS/rest/services/World_Topo_Map/MapServer/tile/{z}/{y}/{x}'],
      tileSize: 256,
      attribution: '© Esri, HERE, Garmin, Intermap, increment P Corp., GEBCO, USGS, FAO',
      maxzoom: 19,
    },
  },
  layers: [
    {
      id: 'esri-topo-layer',
      type: 'raster',
      source: 'esri-topo',
      minzoom: 0,
      maxzoom: 20,
    },
  ],
};

// Dark Tactical Style
const DARK_TACTICAL_STYLE = 'https://tiles.openfreemap.org/styles/dark';

/**
 * Generates an interpolated curved path between two points that mimics natural highway / valley corridors
 */
function generateCurvedPath(
  start: [number, number],
  end: [number, number],
  steps: number = 36
): [number, number][] {
  const points: [number, number][] = [];
  const dx = end[0] - start[0];
  const dy = end[1] - start[1];
  const dist = Math.sqrt(dx * dx + dy * dy);
  const perpX = -dy / (dist || 1);
  const perpY = dx / (dist || 1);
  const bend = Math.min(0.035, dist * 0.14) * (start[0] > end[0] ? 1 : -1);

  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const arc = Math.sin(t * Math.PI) * bend;
    const lng = start[0] + dx * t + perpX * arc;
    const lat = start[1] + dy * t + perpY * arc;
    points.push([Number(lng.toFixed(5)), Number(lat.toFixed(5))]);
  }
  return points;
}

const LivePuneDistrictMap = forwardRef<DistrictMapHandle, LivePuneDistrictMapProps>(
  function LivePuneDistrictMap(
    {
      currentStyle,
      layerState,
      timeOfDay = 'afternoon',
      selectedPlace,
      selectedCategory,
      selectedTaluka,
      searchQuery,
      visitedPlaceSlugs = [],
      onPlaceSelect,
      onTalukaSelect,
      onTalukaHover,
      onCursorMove,
      onCameraChange,
      onCameraUpdate,
      onCinematicStateChange,
      is3d = true,
      lang = 'en',
    },
    ref
  ) {
    const threeTerrainRef = useRef<Pune3DTerrainHandle | null>(null);
    const isModelMode = currentStyle === 'model';

    const modelFilteredPlaces = useMemo(() => {
      const allPlaces = getAllPlaces();
      const q = (searchQuery || '').trim().toLowerCase();
      return allPlaces.filter((p) => {
        if (selectedCategory !== 'all') {
          const resolvedCat = resolvePlaceCategory(p);
          if (p.category_slug !== selectedCategory && resolvedCat !== selectedCategory) {
            if (selectedCategory === 'nature' && (resolvedCat === 'lakes' || resolvedCat === 'viewpoints')) {
              // allow
            } else {
              return false;
            }
          }
        }
        if (selectedTaluka !== 'all') {
          const taluka = getTalukaOrRegion(p.latitude, p.longitude, p.address);
          if (taluka.id !== selectedTaluka && !p.address.toLowerCase().includes(selectedTaluka)) {
            return false;
          }
        }
        if (q) {
          const matches =
            p.name.toLowerCase().includes(q) ||
            (p.name_mr || '').toLowerCase().includes(q) ||
            p.address.toLowerCase().includes(q) ||
            p.category.toLowerCase().includes(q);
          if (!matches) return false;
        }
        return true;
      });
    }, [selectedCategory, selectedTaluka, searchQuery]);

    const wrapperRef = useRef<HTMLDivElement | null>(null);
    const containerRef = useRef<HTMLDivElement | null>(null);
    const mapRef = useRef<maplibregl.Map | null>(null);
    const markersRef = useRef<maplibregl.Marker[]>([]);
    const activeMarkerRef = useRef<maplibregl.Marker | null>(null);
    const travelerMarkerRef = useRef<maplibregl.Marker | null>(null);
    const customWaypointsRef = useRef<maplibregl.Marker[]>([]);
    const explorerMarkerRef = useRef<maplibregl.Marker | null>(null);
    const explorerPosRef = useRef<[number, number]>([73.8553, 18.5196]); // Shaniwar Wada default

    // Real Device GPS & Destination Beacon Refs
    const deviceGpsMarkerRef = useRef<maplibregl.Marker | null>(null);
    const deviceGpsPosRef = useRef<{ latitude: number; longitude: number; accuracyMeters?: number; heading?: number } | null>(null);
    const waypointBeaconMarkerRef = useRef<maplibregl.Marker | null>(null);

    // Animation frame & timer refs
    const routeAnimRef = useRef<number | null>(null);
    const trailAnimRef = useRef<number | null>(null);
    const customRouteAnimRef = useRef<number | null>(null);
    const orbitAnimRef = useRef<number | null>(null);
    const driftAnimRef = useRef<number | null>(null);
    const idleTimerRef = useRef<NodeJS.Timeout | null>(null);

    // Skippable Cinematic Director Refs
    const cinematicActiveRef = useRef<boolean>(false);
    const cinematicTimerRef = useRef<NodeJS.Timeout[]>([]);
    const cinematicCancelRef = useRef<(() => void) | null>(null);

    const [isMapLoaded, setIsMapLoaded] = useState<boolean>(false);
    const [isTilted, setIsTilted] = useState<boolean>(is3d);
    const [isDriftActive, setIsDriftActive] = useState<boolean>(false);
    const [isWebGlUnsupported, setIsWebGlUnsupported] = useState<boolean>(false);
    const isDriftEnabledRef = useRef<boolean>(true);

    // Virtual Explorer Marker Creator & Dynamic Heading Cone
    const initOrUpdateVirtualExplorer = useCallback(
      (m: maplibregl.Map, lng: number, lat: number, bearing: number = 0) => {
        explorerPosRef.current = [lng, lat];
        if (!explorerMarkerRef.current) {
          const el = document.createElement('div');
          el.className = 'virtual-explorer-container group relative flex flex-col items-center cursor-pointer select-none z-40';
          el.innerHTML = `
            <!-- Rotating Dynamic Field-of-View Cone -->
            <div id="explorer-fov-cone" class="absolute -top-12 w-24 h-24 pointer-events-none transition-transform duration-100 ease-out" style="transform: rotate(${bearing}deg);">
              <svg viewBox="0 0 100 100" class="w-full h-full opacity-70 drop-shadow-[0_0_10px_rgba(16,185,129,0.9)]">
                <defs>
                  <radialGradient id="playerFovGrad" cx="50%" cy="100%" r="100%">
                    <stop offset="0%" stop-color="#10b981" stop-opacity="0.85"/>
                    <stop offset="50%" stop-color="#06b6d4" stop-opacity="0.4"/>
                    <stop offset="100%" stop-color="#10b981" stop-opacity="0"/>
                  </radialGradient>
                </defs>
                <polygon points="50,100 12,5 88,5" fill="url(#playerFovGrad)" />
              </svg>
            </div>

            <!-- Outer Pulsing Radar Rings -->
            <span class="absolute -inset-3 rounded-full border-2 border-emerald-400 opacity-60 animate-ping"></span>
            <span class="absolute -inset-1.5 rounded-full border border-cyan-400 opacity-40"></span>

            <!-- Core Player Avatar Marker -->
            <div class="relative w-11 h-11 rounded-2xl bg-zinc-950/95 border-2 border-emerald-400 shadow-[0_0_25px_rgba(16,185,129,0.85)] flex items-center justify-center text-emerald-300">
              <svg viewBox="0 0 24 24" class="w-6 h-6 fill-current">
                <circle cx="12" cy="7" r="4" />
                <path d="M12 13c-4.42 0-8 2.24-8 5v2h16v-2c0-2.76-3.58-5-8-5z" />
              </svg>
            </div>

            <!-- Floating Callout Label -->
            <div class="mt-1 px-2.5 py-0.5 rounded-full bg-black/95 border border-emerald-500/60 text-[9px] font-mono font-black text-emerald-300 tracking-wider flex items-center gap-1.5 shadow-2xl backdrop-blur-md">
              <span class="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse"></span>
              <span>YOU · VIRTUAL EXPLORER</span>
            </div>
          `;

          const marker = new maplibregl.Marker({ element: el, anchor: 'center' })
            .setLngLat([lng, lat])
            .addTo(m);

          explorerMarkerRef.current = marker;
        } else {
          explorerMarkerRef.current.setLngLat([lng, lat]);
          const cone = document.getElementById('explorer-fov-cone');
          if (cone) {
            cone.style.transform = `rotate(${bearing}deg)`;
          }
        }
      },
      []
    );

    // 1. Initialize Map
    useEffect(() => {
      if (!containerRef.current || mapRef.current) return;

      if (typeof window !== 'undefined') {
        try {
          maplibregl.setWorkerUrl(`${window.location.origin}/maplibre-gl-worker.js`);
        } catch {
          maplibregl.setWorkerUrl('/maplibre-gl-worker.js');
        }
      }

      // 0. WebGL Hardware Support Verification
      const isWebGlSupported = (() => {
        if (typeof window === 'undefined') return true;
        if (typeof (maplibregl as any).supported === 'function') {
          return (maplibregl as any).supported({ failIfMajorPerformanceCaveat: false });
        }
        try {
          const testCanvas = document.createElement('canvas');
          return Boolean(
            window.WebGLRenderingContext &&
              (testCanvas.getContext('webgl') || testCanvas.getContext('experimental-webgl'))
          );
        } catch {
          return false;
        }
      })();

      if (!isWebGlSupported) {
        setIsWebGlUnsupported(true);
        return;
      }

      // Adaptive Performance & Mobile Optimization
      const isLowPower =
        typeof navigator !== 'undefined' &&
        ((navigator.hardwareConcurrency && navigator.hardwareConcurrency <= 4) ||
          ((navigator as any).deviceMemory && (navigator as any).deviceMemory < 4) ||
          /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent));

      const isMobileScreen = typeof window !== 'undefined' && window.innerWidth < 768;
      const prefersReducedMotion = typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

      if (prefersReducedMotion) {
        isDriftEnabledRef.current = false;
      }

      const adaptivePixelRatio = isLowPower || isMobileScreen
        ? Math.min(typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1, 1.5)
        : Math.min(typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1, 2.0);

      const initialStyle =
        currentStyle === 'model'
          ? PUNE_3D_MODEL_STYLE
          : currentStyle === 'satellite'
          ? SATELLITE_HYBRID_STYLE
          : currentStyle === 'topo'
          ? TOPO_TERRAIN_STYLE
          : DARK_TACTICAL_STYLE;

      const map = new maplibregl.Map({
        container: containerRef.current,
        style: initialStyle,
        center: DEFAULT_CENTER,
        zoom: isMobileScreen ? 9.5 : DEFAULT_ZOOM,
        pitch: isLowPower ? 45 : DEFAULT_PITCH,
        bearing: DEFAULT_BEARING,
        attributionControl: false,
        pixelRatio: adaptivePixelRatio,
        maxTileCacheSize: isLowPower ? 60 : 220,
      });

      // Canvas WebGL Context Loss Recovery
      const canvas = map.getCanvas();
      const handleContextLost = (e: Event) => {
        e.preventDefault();
        console.warn('[ExplorePune WebGL] WebGL context lost. Pausing animation loops.');
        if (driftAnimRef.current) cancelAnimationFrame(driftAnimRef.current);
        if (routeAnimRef.current) cancelAnimationFrame(routeAnimRef.current);
        if (orbitAnimRef.current) cancelAnimationFrame(orbitAnimRef.current);
        if (trailAnimRef.current) cancelAnimationFrame(trailAnimRef.current);
        if (customRouteAnimRef.current) cancelAnimationFrame(customRouteAnimRef.current);
      };

      const handleContextRestored = () => {
        console.info('[ExplorePune WebGL] WebGL context restored. Re-rendering scene.');
        map.resize();
        setupAllGeographicLayers(map);
      };

      canvas.addEventListener('webglcontextlost', handleContextLost, false);
      canvas.addEventListener('webglcontextrestored', handleContextRestored, false);

      // Throttled camera state emitter (max 60fps via requestAnimationFrame)
      let cameraRaf: number | null = null;
      const reportCamera = () => {
        if (cameraRaf !== null) return;
        cameraRaf = requestAnimationFrame(() => {
          cameraRaf = null;
          if (!mapRef.current) return;
          const pitch = map.getPitch();
          const bearing = map.getBearing();
          const center = map.getCenter();
          const zoom = map.getZoom();
          onCameraChange(pitch, bearing);
          onCameraUpdate?.({
            centerLat: center.lat,
            centerLng: center.lng,
            bearing,
            pitch,
            zoom,
          });

          // Rotate explorer vision cone to match player orientation
          const cone = document.getElementById('explorer-fov-cone');
          if (cone) {
            cone.style.transform = `rotate(${bearing}deg)`;
          }
        });
      };

      map.on('load', () => {
        setIsMapLoaded(true);
        setupAllGeographicLayers(map);
        initOrUpdateVirtualExplorer(map, explorerPosRef.current[0], explorerPosRef.current[1], DEFAULT_BEARING);
        reportCamera();
      });

      // Throttled cursor movement telemetry
      let mouseMoveRaf: number | null = null;
      const handleMouseMove = (e: maplibregl.MapMouseEvent) => {
        handleUserInteraction();
        if (mouseMoveRaf !== null) return;
        mouseMoveRaf = requestAnimationFrame(() => {
          mouseMoveRaf = null;
          onCursorMove(e.lngLat.lat, e.lngLat.lng);
        });
      };
      map.on('mousemove', handleMouseMove);

      map.on('pitch', reportCamera);
      map.on('rotate', reportCamera);
      map.on('move', reportCamera);
      map.on('zoom', reportCamera);

      // Handle user interaction to pause ambient drift
      const handleUserInteraction = () => {
        if (driftAnimRef.current) {
          cancelAnimationFrame(driftAnimRef.current);
          driftAnimRef.current = null;
          setIsDriftActive(false);
        }
        if (idleTimerRef.current) clearTimeout(idleTimerRef.current);
        if (isDriftEnabledRef.current) {
          idleTimerRef.current = setTimeout(() => {
            startAmbientDrift();
          }, 8000);
        }
      };

      map.on('dragstart', handleUserInteraction);
      map.on('zoomstart', handleUserInteraction);
      map.on('rotatestart', handleUserInteraction);
      map.on('pitchstart', handleUserInteraction);

      // GTA Game-Style Keyboard Camera Navigation
      const handleKeyDown = (e: KeyboardEvent) => {
        const target = e.target as HTMLElement | null;
        if (
          target &&
          (target.tagName === 'INPUT' ||
            target.tagName === 'TEXTAREA' ||
            target.isContentEditable)
        ) {
          return;
        }

        const m = mapRef.current;
        if (!m) return;

        const PAN_STEP = 55;
        const ROTATE_STEP = 6;
        const PITCH_STEP = 6;

        switch (e.code) {
          case 'KeyW':
          case 'ArrowUp':
            e.preventDefault();
            m.panBy([0, -PAN_STEP], { duration: 90 });
            handleUserInteraction();
            break;
          case 'KeyS':
          case 'ArrowDown':
            e.preventDefault();
            m.panBy([0, PAN_STEP], { duration: 90 });
            handleUserInteraction();
            break;
          case 'KeyA':
          case 'ArrowLeft':
            e.preventDefault();
            m.panBy([-PAN_STEP, 0], { duration: 90 });
            handleUserInteraction();
            break;
          case 'KeyD':
          case 'ArrowRight':
            e.preventDefault();
            m.panBy([PAN_STEP, 0], { duration: 90 });
            handleUserInteraction();
            break;
          case 'KeyQ':
            e.preventDefault();
            m.setBearing(m.getBearing() - ROTATE_STEP);
            handleUserInteraction();
            break;
          case 'KeyE':
            e.preventDefault();
            m.setBearing(m.getBearing() + ROTATE_STEP);
            handleUserInteraction();
            break;
          case 'KeyR':
            e.preventDefault();
            m.setPitch(Math.min(75, m.getPitch() + PITCH_STEP));
            handleUserInteraction();
            break;
          case 'KeyF':
            e.preventDefault();
            m.setPitch(Math.max(0, m.getPitch() - PITCH_STEP));
            handleUserInteraction();
            break;
          case 'Space':
            e.preventDefault();
            m.easeTo({
              center: DEFAULT_CENTER,
              zoom: DEFAULT_ZOOM,
              pitch: DEFAULT_PITCH,
              bearing: DEFAULT_BEARING,
              duration: 800,
            });
            break;
        }
      };

      window.addEventListener('keydown', handleKeyDown);

      mapRef.current = map;

      return () => {
        window.removeEventListener('keydown', handleKeyDown);
        canvas.removeEventListener('webglcontextlost', handleContextLost);
        canvas.removeEventListener('webglcontextrestored', handleContextRestored);

        if (cameraRaf !== null) cancelAnimationFrame(cameraRaf);
        if (mouseMoveRaf !== null) cancelAnimationFrame(mouseMoveRaf);
        if (routeAnimRef.current) cancelAnimationFrame(routeAnimRef.current);
        if (trailAnimRef.current) cancelAnimationFrame(trailAnimRef.current);
        if (customRouteAnimRef.current) cancelAnimationFrame(customRouteAnimRef.current);
        if (orbitAnimRef.current) cancelAnimationFrame(orbitAnimRef.current);
        if (driftAnimRef.current) cancelAnimationFrame(driftAnimRef.current);
        if (idleTimerRef.current) clearTimeout(idleTimerRef.current);

        cinematicTimerRef.current.forEach((t) => clearTimeout(t));
        cinematicTimerRef.current = [];
        if (cinematicCancelRef.current) {
          cinematicCancelRef.current();
          cinematicCancelRef.current = null;
        }

        markersRef.current.forEach((m) => m.remove());
        markersRef.current = [];
        customWaypointsRef.current.forEach((m) => m.remove());
        customWaypointsRef.current = [];

        if (activeMarkerRef.current) activeMarkerRef.current.remove();
        if (travelerMarkerRef.current) travelerMarkerRef.current.remove();
        if (explorerMarkerRef.current) {
          explorerMarkerRef.current.remove();
          explorerMarkerRef.current = null;
        }
        if (deviceGpsMarkerRef.current) {
          deviceGpsMarkerRef.current.remove();
          deviceGpsMarkerRef.current = null;
        }
        if (waypointBeaconMarkerRef.current) {
          waypointBeaconMarkerRef.current.remove();
          waypointBeaconMarkerRef.current = null;
        }

        map.remove();
        mapRef.current = null;
      };
    }, []);

    // Ambient Slow Cinematic Drift
    const startAmbientDrift = useCallback(() => {
      const map = mapRef.current;
      if (!map || !isDriftEnabledRef.current) return;
      if (driftAnimRef.current) cancelAnimationFrame(driftAnimRef.current);

      setIsDriftActive(true);
      let angle = map.getBearing();

      const driftLoop = () => {
        if (!mapRef.current || !isDriftEnabledRef.current) {
          setIsDriftActive(false);
          return;
        }
        angle = (angle + 0.035) % 360;
        mapRef.current.setBearing(angle);
        driftAnimRef.current = requestAnimationFrame(driftLoop);
      };

      driftAnimRef.current = requestAnimationFrame(driftLoop);
    }, []);

    // 2. Switch Styles Dynamically
    useEffect(() => {
      const map = mapRef.current;
      if (!map || !isMapLoaded) return;

      if (currentStyle === 'model') {
        map.setStyle(PUNE_3D_MODEL_STYLE);
      } else if (currentStyle === 'satellite') {
        map.setStyle(SATELLITE_HYBRID_STYLE);
      } else if (currentStyle === 'topo') {
        map.setStyle(TOPO_TERRAIN_STYLE);
      } else {
        map.setStyle(DARK_TACTICAL_STYLE);
      }

      map.once('styledata', () => {
        setupAllGeographicLayers(map);
        renderPlaceMarkers();
      });
    }, [currentStyle]);

    // Atmospheric Horizon & Sky Lighting with Dynamic WebGL Hillshade Shading
    const updateAtmosphericSky = (map: maplibregl.Map, tod: TimeOfDayKey) => {
      try {
        if (tod === 'sunset' || tod === 'morning') {
          map.setSky({
            'sky-color': '#581c87',
            'horizon-color': '#fb7185',
            'fog-color': '#701a75',
            'fog-ground-blend': 0.45,
            'atmosphere-blend': 0.85,
          });
          if (map.getLayer('pune-terrain-hillshade')) {
            map.setPaintProperty('pune-terrain-hillshade', 'hillshade-illumination-direction', 260);
            map.setPaintProperty('pune-terrain-hillshade', 'hillshade-shadow-color', '#180424');
            map.setPaintProperty('pune-terrain-hillshade', 'hillshade-highlight-color', '#f472b6');
            map.setPaintProperty('pune-terrain-hillshade', 'hillshade-exaggeration', 0.88);
          }
        } else if (tod === 'golden') {
          map.setSky({
            'sky-color': '#ea580c',
            'horizon-color': '#fed7aa',
            'fog-color': '#9a3412',
            'fog-ground-blend': 0.45,
            'atmosphere-blend': 0.85,
          });
          if (map.getLayer('pune-terrain-hillshade')) {
            map.setPaintProperty('pune-terrain-hillshade', 'hillshade-illumination-direction', 245);
            map.setPaintProperty('pune-terrain-hillshade', 'hillshade-shadow-color', '#3b0764');
            map.setPaintProperty('pune-terrain-hillshade', 'hillshade-highlight-color', '#fed7aa');
            map.setPaintProperty('pune-terrain-hillshade', 'hillshade-exaggeration', 0.95);
          }
        } else if (tod === 'night') {
          map.setSky({
            'sky-color': '#020617',
            'horizon-color': '#0f172a',
            'fog-color': '#1e293b',
            'fog-ground-blend': 0.55,
            'atmosphere-blend': 0.9,
          });
          if (map.getLayer('pune-terrain-hillshade')) {
            map.setPaintProperty('pune-terrain-hillshade', 'hillshade-illumination-direction', 180);
            map.setPaintProperty('pune-terrain-hillshade', 'hillshade-shadow-color', '#000000');
            map.setPaintProperty('pune-terrain-hillshade', 'hillshade-highlight-color', '#38bdf8');
            map.setPaintProperty('pune-terrain-hillshade', 'hillshade-exaggeration', 0.45);
          }
        } else {
          // day / afternoon / daylight / auto
          map.setSky({
            'sky-color': '#0284c7',
            'horizon-color': '#bae6fd',
            'fog-color': '#64748b',
            'fog-ground-blend': 0.35,
            'atmosphere-blend': 0.75,
          });
          if (map.getLayer('pune-terrain-hillshade')) {
            map.setPaintProperty('pune-terrain-hillshade', 'hillshade-illumination-direction', 315);
            map.setPaintProperty('pune-terrain-hillshade', 'hillshade-shadow-color', '#0f172a');
            map.setPaintProperty('pune-terrain-hillshade', 'hillshade-highlight-color', '#ffffff');
            map.setPaintProperty('pune-terrain-hillshade', 'hillshade-exaggeration', 0.8);
          }
        }
      } catch (e) {
        console.warn('[MapLibre] setSky / hillshade notice:', e);
      }
    };

    // React to timeOfDay prop changes dynamically
    useEffect(() => {
      const map = mapRef.current;
      if (!map || !isMapLoaded) return;
      updateAtmosphericSky(map, timeOfDay);
    }, [timeOfDay, isMapLoaded]);

    // 3. Setup All Geographic Vector & Boundaries
    const setupAllGeographicLayers = (map: maplibregl.Map) => {
      // 0. Real 3D DEM Terrain Elevation & WebGL Hillshading (AWS Open Data Terrarium Tiles)
      if (!map.getSource('terrarium-dem')) {
        map.addSource('terrarium-dem', {
          type: 'raster-dem',
          tiles: ['https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png'],
          encoding: 'terrarium',
          tileSize: 256,
          maxzoom: 15,
        });
      }

      if (!map.getLayer('pune-terrain-hillshade')) {
        map.addLayer({
          id: 'pune-terrain-hillshade',
          type: 'hillshade',
          source: 'terrarium-dem',
          paint: {
            'hillshade-exaggeration': 0.85,
            'hillshade-shadow-color': '#0f172a',
            'hillshade-highlight-color': '#ffffff',
            'hillshade-accent-color': '#334155',
            'hillshade-illumination-direction': 315,
          },
        });
      }

      if (is3d) {
        try {
          map.setTerrain({ source: 'terrarium-dem', exaggeration: 1.45 });
        } catch (e) {
          console.warn('[MapLibre] 3D Terrain notice:', e);
        }
      }

      updateAtmosphericSky(map, timeOfDay);

      // A. District Perimeter
      if (!map.getSource('pune-district-source')) {
        map.addSource('pune-district-source', {
          type: 'geojson',
          data: getPuneDistrictBoundaryGeoJson(),
        });

        map.addLayer({
          id: 'pune-district-fill',
          type: 'fill',
          source: 'pune-district-source',
          layout: {
            visibility: layerState.districtBoundary ? 'visible' : 'none',
          },
          paint: {
            'fill-color': '#10b981',
            'fill-opacity': 0.04,
          },
        });

        map.addLayer({
          id: 'pune-district-stroke',
          type: 'line',
          source: 'pune-district-source',
          layout: {
            visibility: layerState.districtBoundary ? 'visible' : 'none',
          },
          paint: {
            'line-color': '#10b981',
            'line-width': 2.5,
            'line-opacity': 0.85,
            'line-dasharray': [4, 2],
          },
        });
      }

      // B. 15 Taluka Boundaries
      if (!map.getSource('pune-talukas-source')) {
        map.addSource('pune-talukas-source', {
          type: 'geojson',
          data: getPuneTalukasGeoJson(),
        });

        map.addLayer({
          id: 'pune-talukas-extrusion',
          type: 'fill-extrusion',
          source: 'pune-talukas-source',
          layout: {
            visibility: layerState.talukaBoundaries ? 'visible' : 'none',
          },
          paint: {
            'fill-extrusion-color': ['get', 'fillColor'],
            'fill-extrusion-height': ['get', 'height'],
            'fill-extrusion-base': 0,
            'fill-extrusion-vertical-gradient': true,
            'fill-extrusion-opacity': currentStyle === 'model' ? 0.96 : 0.18,
          },
        });

        map.addLayer({
          id: 'pune-talukas-fill',
          type: 'fill',
          source: 'pune-talukas-source',
          layout: {
            visibility: layerState.talukaBoundaries ? 'visible' : 'none',
          },
          paint: {
            'fill-color': '#10b981',
            'fill-opacity': 0.04,
          },
        });

        map.addLayer({
          id: 'pune-taluka-hover-fill',
          type: 'fill',
          source: 'pune-talukas-source',
          filter: ['==', 'id', ''],
          paint: {
            'fill-color': '#f59e0b',
            'fill-opacity': 0.16,
          },
        });

        // Smooth 3D golden elevation when hovering any Taluka
        map.addLayer({
          id: 'pune-taluka-hover-extrusion',
          type: 'fill-extrusion',
          source: 'pune-talukas-source',
          filter: ['==', 'id', ''],
          paint: {
            'fill-extrusion-color': '#b45309',
            'fill-extrusion-height': ['+', ['get', 'height'], 2000],
            'fill-extrusion-base': 0,
            'fill-extrusion-vertical-gradient': true,
            'fill-extrusion-opacity': 0.88,
            'fill-extrusion-height-transition': { duration: 260, delay: 0 },
          },
        });

        map.addLayer({
          id: 'pune-taluka-hover-glow',
          type: 'line',
          source: 'pune-talukas-source',
          filter: ['==', 'id', ''],
          paint: {
            'line-color': '#f59e0b',
            'line-width': 9,
            'line-blur': 6,
            'line-opacity': 0.72,
          },
        });

        map.addLayer({
          id: 'pune-taluka-hover-stroke',
          type: 'line',
          source: 'pune-talukas-source',
          filter: ['==', 'id', ''],
          paint: {
            'line-color': '#fde047',
            'line-width': 2.6,
            'line-opacity': 0.98,
          },
        });

        map.addLayer({
          id: 'pune-talukas-stroke',
          type: 'line',
          source: 'pune-talukas-source',
          layout: {
            visibility: layerState.talukaBoundaries ? 'visible' : 'none',
          },
          paint: {
            'line-color': '#f59e0b',
            'line-width': 1.8,
            'line-opacity': 0.85,
          },
        });

        // Elevated & glowing 3D block for selected Taluka partition
        map.addLayer({
          id: 'pune-taluka-highlight-extrusion',
          type: 'fill-extrusion',
          source: 'pune-talukas-source',
          filter: ['==', 'id', ''],
          paint: {
            'fill-extrusion-color': '#059669',
            'fill-extrusion-height': ['+', ['get', 'height'], 3200],
            'fill-extrusion-base': 0,
            'fill-extrusion-vertical-gradient': true,
            'fill-extrusion-opacity': 0.96,
          },
        });

        // Outer ambient golden bloom for selected Taluka partition
        map.addLayer({
          id: 'pune-taluka-highlight-bloom',
          type: 'line',
          source: 'pune-talukas-source',
          filter: ['==', 'id', ''],
          paint: {
            'line-color': '#f59e0b',
            'line-width': 24,
            'line-blur': 14,
            'line-opacity': 0.52,
          },
        });

        // Mid radiant glow halo for selected Taluka partition
        map.addLayer({
          id: 'pune-taluka-highlight-glow',
          type: 'line',
          source: 'pune-talukas-source',
          filter: ['==', 'id', ''],
          paint: {
            'line-color': '#fbbf24',
            'line-width': 12,
            'line-blur': 5,
            'line-opacity': 0.88,
          },
        });

        // Highlight selected taluka boundary fill
        map.addLayer({
          id: 'pune-taluka-highlight-fill',
          type: 'fill',
          source: 'pune-talukas-source',
          filter: ['==', 'id', ''],
          paint: {
            'fill-color': '#f59e0b',
            'fill-opacity': 0.18,
          },
        });

        map.addLayer({
          id: 'pune-taluka-highlight-stroke',
          type: 'line',
          source: 'pune-talukas-source',
          filter: ['==', 'id', ''],
          paint: {
            'line-color': '#fef08a',
            'line-width': 3.4,
            'line-opacity': 1,
          },
        });

        // Single-point Taluka Centroids Source (prevents repeated labels)
        if (!map.getSource('pune-taluka-centroids-source')) {
          map.addSource('pune-taluka-centroids-source', {
            type: 'geojson',
            data: getPuneTalukaCentroidsGeoJson(),
          });
        }

        // Studio directional 3D lighting for realistic side-wall depth
        try {
          map.setLight({
            anchor: 'viewport',
            color: '#e2e8f0',
            intensity: 0.55,
            position: [1.4, 210, 35],
          });
        } catch {}

        // Clean single-point Taluka labels centered on each Taluka polygon
        map.addLayer({
          id: 'pune-talukas-labels',
          type: 'symbol',
          source: 'pune-taluka-centroids-source',
          layout: {
            visibility: 'visible',
            'text-field': ['get', lang === 'mr' ? 'nameMr' : 'shortName'],
            'text-font': ['Noto Sans Regular'],
            'text-size': ['interpolate', ['linear'], ['zoom'], 8.5, 10, 10.5, 12.5, 13, 14],
            'text-transform': 'uppercase',
            'text-letter-spacing': 0.08,
            'text-anchor': 'center',
            'text-padding': 6,
            'text-allow-overlap': false,
          },
          paint: {
            'text-color': '#fef08a',
            'text-halo-color': '#020617',
            'text-halo-width': 2.2,
            'text-opacity': 0.95,
          },
        });

        // Interactive click & golden hover elevation on Taluka partitions
        const setHoverFilter = (id: string) => {
          const f: any = ['==', 'id', id];
          if (map.getLayer('pune-taluka-hover-fill')) map.setFilter('pune-taluka-hover-fill', f);
          if (map.getLayer('pune-taluka-hover-extrusion')) map.setFilter('pune-taluka-hover-extrusion', f);
          if (map.getLayer('pune-taluka-hover-glow')) map.setFilter('pune-taluka-hover-glow', f);
          if (map.getLayer('pune-taluka-hover-stroke')) map.setFilter('pune-taluka-hover-stroke', f);
        };

        map.on('mousemove', 'pune-talukas-fill', (ev: any) => {
          map.getCanvas().style.cursor = 'pointer';
          const hoveredId = ev.features?.[0]?.properties?.id || '';
          setHoverFilter(hoveredId);
          if (hoveredId && onTalukaHover && ev.point) {
            onTalukaHover({ talukaId: hoveredId, x: ev.point.x, y: ev.point.y });
          }
        });

        map.on('mouseleave', 'pune-talukas-fill', () => {
          map.getCanvas().style.cursor = '';
          setHoverFilter('');
          onTalukaHover?.(null);
        });

        map.on('click', 'pune-talukas-fill', (ev: any) => {
          const clickedId = ev.features?.[0]?.properties?.id;
          if (clickedId && onTalukaSelect) {
            ambientAudio.playUiBlip(860, 0.05);
            onTalukaSelect(clickedId);
          }
        });
      }

      // C. Rivers & Reservoirs
      if (!map.getSource('pune-rivers-source')) {
        map.addSource('pune-rivers-source', {
          type: 'geojson',
          data: getPuneRiversGeoJson(),
        });

        map.addLayer({
          id: 'pune-rivers-polygons',
          type: 'fill',
          source: 'pune-rivers-source',
          filter: ['==', '$type', 'Polygon'],
          layout: {
            visibility: layerState.rivers ? 'visible' : 'none',
          },
          paint: {
            'fill-color': '#0284c7',
            'fill-opacity': 0.5,
          },
        });

        map.addLayer({
          id: 'pune-rivers-lines',
          type: 'line',
          source: 'pune-rivers-source',
          filter: ['==', '$type', 'LineString'],
          layout: {
            visibility: layerState.rivers ? 'visible' : 'none',
          },
          paint: {
            'line-color': '#38bdf8',
            'line-width': 2.8,
            'line-opacity': 0.85,
          },
        });
      }

      // D. Major Highways
      if (!map.getSource('pune-highways-source')) {
        map.addSource('pune-highways-source', {
          type: 'geojson',
          data: getPuneHighwaysGeoJson(),
        });

        map.addLayer({
          id: 'pune-highways-lines',
          type: 'line',
          source: 'pune-highways-source',
          layout: {
            visibility: layerState.highways ? 'visible' : 'none',
          },
          paint: {
            'line-color': '#fbbf24',
            'line-width': 2.2,
            'line-opacity': 0.75,
            'line-dasharray': [4, 1.5],
          },
        });
      }

      // E. Driving Route Line Source
      if (!map.getSource('driving-route-source')) {
        map.addSource('driving-route-source', {
          type: 'geojson',
          data: {
            type: 'FeatureCollection',
            features: [],
          },
        });

        map.addLayer({
          id: 'driving-route-line',
          type: 'line',
          source: 'driving-route-source',
          layout: {
            'line-join': 'round',
            'line-cap': 'round',
          },
          paint: {
            'line-color': '#06b6d4',
            'line-width': 4.5,
            'line-opacity': 0.95,
          },
        });
      }

      // F. Story Trail Line Source
      if (!map.getSource('story-trail-source')) {
        map.addSource('story-trail-source', {
          type: 'geojson',
          data: {
            type: 'FeatureCollection',
            features: [],
          },
        });

        map.addLayer({
          id: 'story-trail-line',
          type: 'line',
          source: 'story-trail-source',
          layout: {
            'line-join': 'round',
            'line-cap': 'round',
          },
          paint: {
            'line-color': '#ef4444',
            'line-width': 4.2,
            'line-opacity': 0.95,
            'line-dasharray': [3, 2],
          },
        });
      }

      // G. Custom Multi-Stop Route Line Source
      if (!map.getSource('custom-route-source')) {
        map.addSource('custom-route-source', {
          type: 'geojson',
          data: {
            type: 'FeatureCollection',
            features: [],
          },
        });

        map.addLayer({
          id: 'custom-route-line',
          type: 'line',
          source: 'custom-route-source',
          layout: {
            'line-join': 'round',
            'line-cap': 'round',
          },
          paint: {
            'line-color': '#10b981',
            'line-width': 4.5,
            'line-opacity': 0.95,
          },
        });
      }

      // H. GTA GPS Glowing Waypoint Route (Dual-Layered Neon Trail)
      if (!map.getSource('gta-waypoint-source')) {
        map.addSource('gta-waypoint-source', {
          type: 'geojson',
          data: {
            type: 'FeatureCollection',
            features: [],
          },
        });

        // Outer Neon Glow Trail
        map.addLayer({
          id: 'gta-waypoint-glow',
          type: 'line',
          source: 'gta-waypoint-source',
          layout: {
            'line-join': 'round',
            'line-cap': 'round',
          },
          paint: {
            'line-color': '#06b6d4',
            'line-width': 10,
            'line-opacity': 0.5,
            'line-blur': 4,
          },
        });

        // Inner Laser Core
        map.addLayer({
          id: 'gta-waypoint-core',
          type: 'line',
          source: 'gta-waypoint-source',
          layout: {
            'line-join': 'round',
            'line-cap': 'round',
          },
          paint: {
            'line-color': '#ffffff',
            'line-width': 3.5,
            'line-opacity': 0.95,
          },
        });
      }

      // Real Device GPS Accuracy Radius Circle
      if (!map.getSource('user-gps-accuracy-source')) {
        map.addSource('user-gps-accuracy-source', {
          type: 'geojson',
          data: {
            type: 'FeatureCollection',
            features: [],
          },
        });

        map.addLayer({
          id: 'user-gps-accuracy-fill',
          type: 'fill',
          source: 'user-gps-accuracy-source',
          paint: {
            'fill-color': '#0284c7',
            'fill-opacity': 0.15,
          },
        });

        map.addLayer({
          id: 'user-gps-accuracy-stroke',
          type: 'line',
          source: 'user-gps-accuracy-source',
          paint: {
            'line-color': '#38bdf8',
            'line-width': 1.8,
            'line-opacity': 0.75,
            'line-dasharray': [3, 2],
          },
        });
      }

      // I. Protected Forest Reserves & Wildlife Sanctuaries (Canopy Layer)
      if (!map.getSource('pune-forests-source')) {
        map.addSource('pune-forests-source', {
          type: 'geojson',
          data: getPuneForestReservesGeoJson(),
        });

        map.addLayer({
          id: 'pune-forests-fill',
          type: 'fill',
          source: 'pune-forests-source',
          paint: {
            'fill-color': '#059669',
            'fill-opacity': 0.16,
          },
        });

        map.addLayer({
          id: 'pune-forests-stroke',
          type: 'line',
          source: 'pune-forests-source',
          paint: {
            'line-color': '#10b981',
            'line-width': 1.6,
            'line-opacity': 0.65,
            'line-dasharray': [3, 2],
          },
        });
      }

      // J. Sahyadri Mountain Ridgelines & Crest Water Divide
      if (!map.getSource('pune-mountains-source')) {
        map.addSource('pune-mountains-source', {
          type: 'geojson',
          data: getPuneMountainRangesGeoJson(),
        });

        map.addLayer({
          id: 'pune-mountains-glow',
          type: 'line',
          source: 'pune-mountains-source',
          paint: {
            'line-color': '#f59e0b',
            'line-width': 5,
            'line-opacity': 0.25,
            'line-blur': 2,
          },
        });

        map.addLayer({
          id: 'pune-mountains-line',
          type: 'line',
          source: 'pune-mountains-source',
          paint: {
            'line-color': '#d97706',
            'line-width': 2.2,
            'line-opacity': 0.8,
            'line-dasharray': [6, 2],
          },
        });
      }

      // K. Pune Central Railway Corridors
      if (!map.getSource('pune-railways-source')) {
        map.addSource('pune-railways-source', {
          type: 'geojson',
          data: getPuneRailwaysGeoJson(),
        });

        map.addLayer({
          id: 'pune-railways-bed',
          type: 'line',
          source: 'pune-railways-source',
          paint: {
            'line-color': '#334155',
            'line-width': 3.5,
            'line-opacity': 0.85,
          },
        });

        map.addLayer({
          id: 'pune-railways-ties',
          type: 'line',
          source: 'pune-railways-source',
          paint: {
            'line-color': '#e2e8f0',
            'line-width': 1.8,
            'line-opacity': 0.95,
            'line-dasharray': [2, 3],
          },
        });
      }

      // L. Pune City Heritage Bridges (Mula-Mutha river crossings)
      if (!map.getSource('pune-bridges-source')) {
        map.addSource('pune-bridges-source', {
          type: 'geojson',
          data: getPuneBridgesGeoJson(),
        });

        map.addLayer({
          id: 'pune-bridges-circles',
          type: 'circle',
          source: 'pune-bridges-source',
          minzoom: 11,
          paint: {
            'circle-radius': 6,
            'circle-color': '#f97316',
            'circle-stroke-width': 2,
            'circle-stroke-color': '#ffffff',
            'circle-opacity': 0.9,
          },
        });
      }

      // 3D Building Extrusions for Open-World Mode (if building data is present)
      try {
        const style = map.getStyle();
        const hasBuildingLayer = style.layers?.some((l) => (l as unknown as { 'source-layer'?: string })['source-layer'] === 'building');
        if (hasBuildingLayer && !map.getLayer('3d-buildings-extrusion')) {
          map.addLayer({
            id: '3d-buildings-extrusion',
            source: 'openmaptiles',
            'source-layer': 'building',
            filter: ['==', 'extrude', 'true'],
            type: 'fill-extrusion',
            minzoom: 13,
            paint: {
              'fill-extrusion-color': '#1e293b',
              'fill-extrusion-height': ['coalesce', ['get', 'render_height'], ['get', 'height'], 15],
              'fill-extrusion-base': ['coalesce', ['get', 'render_min_height'], ['get', 'min_height'], 0],
              'fill-extrusion-opacity': 0.85,
            },
          });
        }
      } catch {}

      renderPlaceMarkers();
    };

    // 4. Update Layer Visibilities based on layerState prop
    useEffect(() => {
      const map = mapRef.current;
      if (!map || !isMapLoaded) return;

      const setVisibility = (layerId: string, visible: boolean) => {
        if (map.getLayer(layerId)) {
          map.setLayoutProperty(layerId, 'visibility', visible ? 'visible' : 'none');
        }
      };

      setVisibility('pune-district-fill', layerState.districtBoundary);
      setVisibility('pune-district-stroke', layerState.districtBoundary);
      setVisibility('pune-talukas-fill', layerState.talukaBoundaries);
      setVisibility('pune-talukas-stroke', layerState.talukaBoundaries);
      setVisibility('pune-talukas-labels', layerState.talukaBoundaries);
      setVisibility('pune-rivers-polygons', layerState.rivers);
      setVisibility('pune-rivers-lines', layerState.rivers);
      setVisibility('pune-highways-lines', layerState.highways);

      // Markers visibility
      markersRef.current.forEach((m) => {
        const el = m.getElement();
        if (el) el.style.display = layerState.markers ? 'flex' : 'none';
      });
    }, [layerState, isMapLoaded]);

    // 5. Update Taluka Highlight Filter & Label Language
    useEffect(() => {
      const map = mapRef.current;
      if (!map || !isMapLoaded) return;

      if (map.getLayer('pune-talukas-labels')) {
        map.setLayoutProperty(
          'pune-talukas-labels',
          'text-field',
          ['get', lang === 'mr' ? 'nameMr' : 'shortName']
        );
      }

      const filter: any =
        selectedTaluka && selectedTaluka !== 'all' ? ['==', 'id', selectedTaluka] : ['==', 'id', ''];
      if (map.getLayer('pune-taluka-highlight-fill')) {
        map.setFilter('pune-taluka-highlight-fill', filter);
      }
      if (map.getLayer('pune-taluka-highlight-extrusion')) {
        map.setFilter('pune-taluka-highlight-extrusion', filter);
      }
      if (map.getLayer('pune-taluka-highlight-stroke')) {
        map.setFilter('pune-taluka-highlight-stroke', filter);
      }
      if (map.getLayer('pune-taluka-highlight-glow')) {
        map.setFilter('pune-taluka-highlight-glow', filter);
      }
      if (map.getLayer('pune-taluka-highlight-bloom')) {
        map.setFilter('pune-taluka-highlight-bloom', filter);
      }

      if (!selectedTaluka || selectedTaluka === 'all') return;

      // Subtle breathing glow animation on the selected taluka border
      let phase = 0;
      const pulseTimer = setInterval(() => {
        phase += 0.22;
        const wave = 0.5 + 0.5 * Math.sin(phase);
        try {
          if (map.getLayer('pune-taluka-highlight-bloom')) {
            map.setPaintProperty('pune-taluka-highlight-bloom', 'line-opacity', 0.35 + wave * 0.32);
            map.setPaintProperty('pune-taluka-highlight-bloom', 'line-width', 20 + wave * 8);
          }
          if (map.getLayer('pune-taluka-highlight-glow')) {
            map.setPaintProperty('pune-taluka-highlight-glow', 'line-opacity', 0.72 + wave * 0.26);
          }
        } catch {}
      }, 90);

      return () => clearInterval(pulseTimer);
    }, [selectedTaluka, isMapLoaded]);

    // 6. Sync 3D Perspective & Camera Pitch when is3d changes
    useEffect(() => {
      const map = mapRef.current;
      if (!map || !isMapLoaded) return;

      setIsTilted(is3d);
      if (is3d) {
        try {
          if (map.getSource('terrarium-dem')) {
            map.setTerrain({ source: 'terrarium-dem', exaggeration: 1.45 });
          }
          map.easeTo({ pitch: 60, bearing: -20, duration: 800 });
        } catch (e) {
          console.warn('Set pitch notice:', e);
        }
      } else {
        try {
          map.setTerrain(null);
          map.easeTo({ pitch: 0, bearing: 0, duration: 800 });
        } catch (e) {
          console.warn('Clear pitch notice:', e);
        }
      }
    }, [is3d, isMapLoaded]);

    // 7. Render All 220 Location Markers with Level of Detail & Hover Cards
    const renderPlaceMarkers = () => {
      const map = mapRef.current;
      if (!map) return;

      // Clear existing markers
      markersRef.current.forEach((m) => m.remove());
      markersRef.current = [];

      const allPlaces = getAllPlaces();
      const q = searchQuery.trim().toLowerCase();
      const currentZoom = map.getZoom();
      const isFiltered = selectedCategory !== 'all' || selectedTaluka !== 'all' || Boolean(q);

      const filtered = allPlaces.filter((p) => {
        if (selectedCategory !== 'all') {
          const resolvedCat = resolvePlaceCategory(p);
          if (p.category_slug !== selectedCategory && resolvedCat !== selectedCategory) {
            if (selectedCategory === 'nature' && (resolvedCat === 'lakes' || resolvedCat === 'viewpoints')) {
              // match nature umbrella
            } else {
              return false;
            }
          }
        }
        if (selectedTaluka !== 'all') {
          const taluka = getTalukaOrRegion(p.latitude, p.longitude, p.address);
          if (taluka.id !== selectedTaluka && !taluka.nameEn.toLowerCase().includes(selectedTaluka.toLowerCase())) {
            return false;
          }
        }
        if (q) {
          const nameEn = (p.name || '').toLowerCase();
          const nameMr = (p.name_mr || '').toLowerCase();
          const latStr = p.latitude.toString();
          const lngStr = p.longitude.toString();
          const resolvedCat = resolvePlaceCategory(p);
          const catCfg = CATEGORY_CONFIGS[resolvedCat] || CATEGORY_CONFIGS.other;
          const matchName = nameEn.includes(q) || nameMr.includes(q);
          const matchCoords = latStr.includes(q) || lngStr.includes(q);
          const matchCat =
            p.category_slug.toLowerCase().includes(q) ||
            resolvedCat.toLowerCase().includes(q) ||
            catCfg.labelEn.toLowerCase().includes(q) ||
            catCfg.labelMr.toLowerCase().includes(q);
          return matchName || matchCoords || matchCat;
        }
        return true;
      });

      const maxDomPins = isFiltered ? 32 : 10;
      let renderedCount = 0;

      filtered.forEach((place) => {
        const isFlagship = FLAGSHIP_SLUGS.includes(place.slug);

        // Lag-Free LOD: At district overview without an active Taluka or search filter,
        // render only the 10 flagship destinations to guarantee 60fps 3D performance.
        // Clicking any Taluka partition reveals all locations inside that Taluka cleanly.
        if (!isFiltered && !isFlagship) {
          return;
        }
        if (renderedCount >= maxDomPins) {
          return;
        }
        renderedCount++;

        const el = document.createElement('div');
        el.className = 'explore-place-marker group relative flex flex-col items-center cursor-pointer select-none';

        const catKey = resolvePlaceCategory(place);
        const catCfg = CATEGORY_CONFIGS[catKey] || CATEGORY_CONFIGS.other;
        const isSelected = selectedPlace?.slug === place.slug;
        const isVisited = visitedPlaceSlugs?.includes(place.slug) || false;

        const coordsStr = `${place.latitude.toFixed(4)}, ${place.longitude.toFixed(4)}`;
        const escapeHtml = (str: string) =>
          str.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
        const rawPlaceName = lang === 'mr' ? place.name_mr || place.name : place.name;
        const placeName = escapeHtml(String(rawPlaceName || ''));
        const safeImgUrl = escapeHtml(String(place.image_url || '/images/hero-shaniwar-wada.webp'));
        const taluka = getTalukaOrRegion(place.latitude, place.longitude, place.address);
        const dist = calculateDistanceKm(18.5204, 73.8567, place.latitude, place.longitude);
        const elevation = getElevationEstimate(place.latitude, place.longitude, place.category_slug);
        const pinSvg = generateCategoryPinSvg(catKey, { isSelected, isVisited });

        el.innerHTML = `
          <!-- Interactive Floating Hover Card -->
          <div class="pointer-events-none absolute bottom-full mb-3 left-1/2 -translate-x-1/2 w-64 p-3 rounded-2xl bg-slate-950/95 border shadow-2xl opacity-0 group-hover:opacity-100 group-hover:-translate-y-1 transition-all duration-150 z-50 text-white" style="border-color: ${catCfg.color}88;">
            <div class="relative h-24 w-full rounded-xl overflow-hidden bg-zinc-900 mb-2">
              <img src="${safeImgUrl}" alt="${placeName}" class="w-full h-full object-cover" loading="lazy" decoding="async" />
              <div class="absolute inset-0 bg-gradient-to-t from-black/85 via-black/20 to-transparent"></div>
              <span class="absolute top-2 left-2 px-2 py-0.5 rounded-md text-[9px] font-mono font-black uppercase tracking-wider text-white shadow-md" style="background-color: ${catCfg.color};">
                ${lang === 'mr' ? catCfg.labelMr : catCfg.labelEn}
              </span>
              <span class="absolute bottom-1.5 right-2 px-1.5 py-0.5 rounded text-[8px] font-mono text-white/90 bg-black/80 border border-white/10">
                ${taluka.nameEn.split(' ')[0]}
              </span>
            </div>
            <div class="font-black text-xs text-white truncate px-0.5 leading-snug">${placeName}</div>
            <div class="flex items-center justify-between text-[9px] font-mono text-white/60 mt-1 px-0.5">
              <span class="text-amber-300 font-bold">${coordsStr}</span>
              <span class="text-emerald-400 font-bold">${dist} km</span>
              <span class="text-cyan-300">⛰️ ~${elevation}m</span>
            </div>
            <div class="mt-2 pt-1.5 border-t border-white/10 text-[9px] font-mono text-center font-bold uppercase tracking-wider" style="color: ${catCfg.borderColor};">
              ${lang === 'mr' ? 'क्लिक करून 3D मध्ये पहा ↗' : 'Click to Fly & Orbit 3D ↗'}
            </div>
          </div>

          <!-- Pin Head Badge (Selected always visible, flagships when zoomed in, others on hover) -->
          <div class="marker-title-badge ${isSelected || (isFlagship && currentZoom >= 12.2) ? 'flex' : 'hidden group-hover:flex'} items-center gap-1.5 px-2.5 py-1 rounded-full bg-slate-950/90 text-white border text-[10px] font-mono whitespace-nowrap shadow-2xl mb-1 transition-transform group-hover:scale-105" style="border-color: ${catCfg.color}99;">
            <span class="w-2 h-2 rounded-full" style="background-color: ${catCfg.color};"></span>
            <span class="font-bold text-white text-[10px]">${placeName}</span>
            <span class="text-[9px] text-amber-300 font-bold ml-1">⛰️~${elevation}m</span>
          </div>

          <!-- Vector Teardrop Pin with Sharp Bottom Pointer -->
          <div class="relative flex items-center justify-center transition-all duration-200 group-hover:-translate-y-1.5 group-hover:scale-110 ${isSelected ? 'scale-125 z-40' : ''}">
            ${isSelected ? `<span class="absolute -inset-2 rounded-full opacity-75 pin-ripple-anim" style="background-color: ${catCfg.glowColor};"></span>` : ''}
            ${pinSvg}
          </div>
        `;

        el.addEventListener('mouseenter', () => {
          ambientAudio.playUiBlip(720, 0.03);
        });

        el.addEventListener('click', (ev) => {
          ev.stopPropagation();
          ambientAudio.playUiBlip(980, 0.06);
          onPlaceSelect(place);
        });

        const marker = new maplibregl.Marker({ element: el, anchor: 'bottom' })
          .setLngLat([place.longitude, place.latitude])
          .addTo(map);

        if (!layerState.markers) {
          el.style.display = 'none';
        }

        markersRef.current.push(marker);
      });
    };

    // Update markers when filters, search, or LOD zoom levels change
    useEffect(() => {
      const map = mapRef.current;
      if (!isMapLoaded || !map) return;

      renderPlaceMarkers();

      let lastZoomCategory = map.getZoom() >= 9.8;
      const handleZoomEnd = () => {
        const newZoomCategory = map.getZoom() >= 9.8;
        if (newZoomCategory !== lastZoomCategory) {
          lastZoomCategory = newZoomCategory;
          renderPlaceMarkers();
        }
      };

      map.on('zoomend', handleZoomEnd);
      return () => {
        map.off('zoomend', handleZoomEnd);
      };
    }, [selectedCategory, selectedTaluka, searchQuery, isMapLoaded, lang, selectedPlace, visitedPlaceSlugs]);

    // 8. Active Selected Place Indicator
    useEffect(() => {
      const map = mapRef.current;
      if (!map || !selectedPlace) {
        if (activeMarkerRef.current) {
          activeMarkerRef.current.remove();
          activeMarkerRef.current = null;
        }
        return;
      }

      if (activeMarkerRef.current) {
        activeMarkerRef.current.remove();
      }

      const activeEl = document.createElement('div');
      activeEl.className = 'flex flex-col items-center pointer-events-none z-40 select-none';
      const coordsText = formatCoordinatesDD(selectedPlace.latitude, selectedPlace.longitude, 5);
      const name = lang === 'mr' ? selectedPlace.name_mr || selectedPlace.name : selectedPlace.name;
      const catKey = resolvePlaceCategory(selectedPlace);
      const catCfg = CATEGORY_CONFIGS[catKey] || CATEGORY_CONFIGS.other;

      activeEl.innerHTML = `
        <div class="px-3.5 py-1.5 rounded-2xl bg-black/95 text-white border-2 shadow-2xl backdrop-blur-xl mb-2 text-center animate-bounce" style="border-color: ${catCfg.color}; box-shadow: 0 0 25px ${catCfg.glowColor};">
          <div class="text-xs font-black uppercase tracking-wider truncate max-w-[220px]" style="color: ${catCfg.borderColor};">${name}</div>
          <div class="text-[9px] font-mono text-amber-300 font-bold tracking-tight">${coordsText}</div>
        </div>
        <div class="relative flex items-center justify-center">
          <span class="animate-ping absolute inline-flex h-12 w-12 rounded-full opacity-75" style="background-color: ${catCfg.color};"></span>
          <span class="relative inline-flex rounded-full h-6 w-6 border-2 border-white shadow-2xl" style="background-color: ${catCfg.color};"></span>
        </div>
      `;

      const marker = new maplibregl.Marker({ element: activeEl, anchor: 'bottom' })
        .setLngLat([selectedPlace.longitude, selectedPlace.latitude])
        .addTo(map);

      activeMarkerRef.current = marker;
    }, [selectedPlace, lang]);

    // 9. Imperative Handle Methods
    useImperativeHandle(ref, () => ({
      flyToPlace: (place: ExperiencePlace) => {
        if (isModelMode && threeTerrainRef.current) {
          threeTerrainRef.current.flyToPlace(place);
          return;
        }
        const map = mapRef.current;
        if (!map) return;
        map.flyTo({
          center: [place.longitude, place.latitude],
          zoom: 15.2,
          pitch: isTilted ? 54 : 0,
          bearing: -20,
          duration: 1800,
          essential: true,
        });
      },

      flyToCoordinates: (lat: number, lng: number, zoom = 14, pitch = 45, bearing = -15) => {
        if (isModelMode && threeTerrainRef.current) {
          threeTerrainRef.current.flyToCoordinates(lat, lng, zoom);
          return;
        }
        const map = mapRef.current;
        if (!map) return;
        map.flyTo({
          center: [lng, lat],
          zoom,
          pitch: isTilted ? pitch : 0,
          bearing,
          duration: 1800,
          essential: true,
        });
      },

      flyToTaluka: (talukaId: string) => {
        if (isModelMode && threeTerrainRef.current) {
          if (talukaId === 'all') {
            threeTerrainRef.current.resetDistrictView();
          } else {
            threeTerrainRef.current.flyToTaluka(talukaId);
          }
          return;
        }
        const map = mapRef.current;
        if (!map) return;
        if (talukaId === 'all') {
          map.fitBounds(PUNE_DISTRICT_BOUNDS, {
            padding: 60,
            duration: 1800,
            pitch: isTilted ? DEFAULT_PITCH : 0,
          });
          return;
        }
        const taluka = PUNE_TALUKAS.find((t) => t.id === talukaId);
        if (taluka) {
          map.fitBounds(taluka.bounds, { padding: 50, duration: 1800, pitch: isTilted ? 48 : 0 });
        }
      },

      resetDistrictView: () => {
        if (isModelMode && threeTerrainRef.current) {
          threeTerrainRef.current.resetDistrictView();
          return;
        }
        const map = mapRef.current;
        if (!map) return;
        map.fitBounds(PUNE_DISTRICT_BOUNDS, {
          padding: 60,
          duration: 1600,
          pitch: isTilted ? DEFAULT_PITCH : 0,
        });
      },

      zoomIn: () => {
        if (isModelMode && threeTerrainRef.current) {
          threeTerrainRef.current.zoomIn();
          return;
        }
        mapRef.current?.zoomIn();
      },
      zoomOut: () => {
        if (isModelMode && threeTerrainRef.current) {
          threeTerrainRef.current.zoomOut();
          return;
        }
        mapRef.current?.zoomOut();
      },

      toggleTilt: () => {
        if (isModelMode && threeTerrainRef.current) {
          threeTerrainRef.current.toggleTilt();
          return;
        }
        const map = mapRef.current;
        if (!map) return;
        const nextTilt = !isTilted;
        setIsTilted(nextTilt);
        if (nextTilt) {
          map.easeTo({ pitch: 55, bearing: -15, duration: 800 });
        } else {
          map.easeTo({ pitch: 0, bearing: 0, duration: 800 });
        }
      },

      setStyle: (style: MapStyleKey) => {
        // Handled via prop
      },

      locateUser: () => {
        if (!navigator.geolocation || !mapRef.current) {
          alert(lang === 'mr' ? 'लोकेशन परमिशन उपलब्ध नाही' : 'Geolocation is not supported by your browser.');
          return;
        }

        navigator.geolocation.getCurrentPosition(
          (pos) => {
            const { latitude, longitude } = pos.coords;
            const m = mapRef.current;
            if (!m) return;
            initOrUpdateVirtualExplorer(m, longitude, latitude, m.getBearing());
            m.flyTo({
              center: [longitude, latitude],
              zoom: 14.8,
              pitch: isTilted ? 55 : 0,
              duration: 1800,
            });
          },
          (err) => {
            console.warn('Geolocation error:', err.message);
            alert(lang === 'mr' ? 'कृपया ब्राऊझर लोकेशन परमिशन सुरू करा' : 'Please allow location permission to view your location.');
          },
          { enableHighAccuracy: true, timeout: 8000 }
        );
      },

      // Progressive Animated Driving Route Line Drawing with Moving Traveler Beacon
      setDrivingRoute: (start: [number, number], end: [number, number]) => {
        const map = mapRef.current;
        if (!map) return;

        // Cancel prior route animations
        if (routeAnimRef.current) {
          cancelAnimationFrame(routeAnimRef.current);
          routeAnimRef.current = null;
        }
        if (travelerMarkerRef.current) {
          travelerMarkerRef.current.remove();
          travelerMarkerRef.current = null;
        }

        const fullCoords = generateCurvedPath(start, end, 36);

        // Create glowing traveler beacon
        const travelerEl = document.createElement('div');
        travelerEl.className = 'relative flex items-center justify-center pointer-events-none z-30';
        travelerEl.innerHTML = `
          <span class="absolute inline-flex h-8 w-8 rounded-full bg-cyan-400/50 animate-ping"></span>
          <span class="relative inline-flex items-center justify-center rounded-full h-7 w-7 bg-cyan-600 border-2 border-white shadow-2xl text-white">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor">
              <polygon points="12 2 19 21 12 17 5 21 12 2"></polygon>
            </svg>
          </span>
        `;

        const marker = new maplibregl.Marker({ element: travelerEl, anchor: 'center' })
          .setLngLat(start)
          .addTo(map);
        travelerMarkerRef.current = marker;

        // Fit map bounds
        const bounds = new maplibregl.LngLatBounds(start, end);
        map.fitBounds(bounds, { padding: 90, duration: 1600, pitch: isTilted ? 48 : 0 });

        let step = 1;
        const animate = () => {
          if (!mapRef.current) return;
          const currentSlice = fullCoords.slice(0, step);
          const src = mapRef.current.getSource('driving-route-source') as maplibregl.GeoJSONSource;
          if (src) {
            src.setData({
              type: 'FeatureCollection',
              features: [
                {
                  type: 'Feature',
                  geometry: {
                    type: 'LineString',
                    coordinates: currentSlice,
                  },
                  properties: {},
                },
              ],
            });
          }

          const tip = fullCoords[step - 1];
          if (tip && travelerMarkerRef.current) {
            travelerMarkerRef.current.setLngLat(tip);
          }

          if (step < fullCoords.length) {
            step += 1;
            routeAnimRef.current = requestAnimationFrame(animate);
          }
        };

        routeAnimRef.current = requestAnimationFrame(animate);
      },

      clearDrivingRoute: () => {
        const map = mapRef.current;
        if (routeAnimRef.current) {
          cancelAnimationFrame(routeAnimRef.current);
          routeAnimRef.current = null;
        }
        if (travelerMarkerRef.current) {
          travelerMarkerRef.current.remove();
          travelerMarkerRef.current = null;
        }
        if (!map) return;
        const src = map.getSource('driving-route-source') as maplibregl.GeoJSONSource;
        if (src) {
          src.setData({ type: 'FeatureCollection', features: [] });
        }
      },

      // Progressive Animated Story Trail Drawing
      setStoryTrailLine: (coords: [number, number][]) => {
        const map = mapRef.current;
        if (!map || coords.length === 0) return;

        if (trailAnimRef.current) {
          cancelAnimationFrame(trailAnimRef.current);
          trailAnimRef.current = null;
        }

        const interpolated: [number, number][] = [];
        for (let i = 0; i < coords.length - 1; i++) {
          const seg = generateCurvedPath(coords[i], coords[i + 1], 16);
          interpolated.push(...seg);
        }
        if (interpolated.length === 0) interpolated.push(...coords);

        const bounds = new maplibregl.LngLatBounds(coords[0], coords[0]);
        coords.forEach((pt) => bounds.extend(pt));
        map.fitBounds(bounds, { padding: 80, duration: 1800, pitch: isTilted ? 50 : 0 });

        let step = 1;
        const animateTrail = () => {
          if (!mapRef.current) return;
          const currentSlice = interpolated.slice(0, step);
          const src = mapRef.current.getSource('story-trail-source') as maplibregl.GeoJSONSource;
          if (src) {
            src.setData({
              type: 'FeatureCollection',
              features: [
                {
                  type: 'Feature',
                  geometry: {
                    type: 'LineString',
                    coordinates: currentSlice,
                  },
                  properties: {},
                },
              ],
            });
          }

          if (step < interpolated.length) {
            step += 1;
            trailAnimRef.current = requestAnimationFrame(animateTrail);
          }
        };

        trailAnimRef.current = requestAnimationFrame(animateTrail);
      },

      clearStoryTrailLine: () => {
        const map = mapRef.current;
        if (trailAnimRef.current) {
          cancelAnimationFrame(trailAnimRef.current);
          trailAnimRef.current = null;
        }
        if (!map) return;
        const src = map.getSource('story-trail-source') as maplibregl.GeoJSONSource;
        if (src) {
          src.setData({ type: 'FeatureCollection', features: [] });
        }
      },

      // Custom Multi-Stop Trail Drawing & Numbered Waypoints
      setCustomRouteLine: (coords: [number, number][]) => {
        const map = mapRef.current;
        if (!map || coords.length === 0) return;

        if (customRouteAnimRef.current) {
          cancelAnimationFrame(customRouteAnimRef.current);
          customRouteAnimRef.current = null;
        }
        customWaypointsRef.current.forEach((m) => m.remove());
        customWaypointsRef.current = [];

        // Add numbered waypoint markers
        coords.forEach((coord, idx) => {
          const wpEl = document.createElement('div');
          wpEl.className = 'flex items-center justify-center pointer-events-none z-30';
          wpEl.innerHTML = `
            <div class="w-6 h-6 rounded-full bg-emerald-500 text-black border-2 border-white shadow-xl flex items-center justify-center font-mono font-black text-[11px] animate-pulse">
              ${idx + 1}
            </div>
          `;
          const m = new maplibregl.Marker({ element: wpEl, anchor: 'center' })
            .setLngLat(coord)
            .addTo(map);
          customWaypointsRef.current.push(m);
        });

        // Generate curved path across all waypoints
        const interpolated: [number, number][] = [];
        for (let i = 0; i < coords.length - 1; i++) {
          const seg = generateCurvedPath(coords[i], coords[i + 1], 18);
          interpolated.push(...seg);
        }
        if (interpolated.length === 0) interpolated.push(...coords);

        const bounds = new maplibregl.LngLatBounds(coords[0], coords[0]);
        coords.forEach((pt) => bounds.extend(pt));
        map.fitBounds(bounds, { padding: 90, duration: 1800, pitch: isTilted ? 48 : 0 });

        let step = 1;
        const animate = () => {
          if (!mapRef.current) return;
          const currentSlice = interpolated.slice(0, step);
          const src = mapRef.current.getSource('custom-route-source') as maplibregl.GeoJSONSource;
          if (src) {
            src.setData({
              type: 'FeatureCollection',
              features: [
                {
                  type: 'Feature',
                  geometry: {
                    type: 'LineString',
                    coordinates: currentSlice,
                  },
                  properties: {},
                },
              ],
            });
          }

          if (step < interpolated.length) {
            step += 1;
            customRouteAnimRef.current = requestAnimationFrame(animate);
          }
        };

        customRouteAnimRef.current = requestAnimationFrame(animate);
      },

      clearCustomRouteLine: () => {
        const map = mapRef.current;
        if (customRouteAnimRef.current) {
          cancelAnimationFrame(customRouteAnimRef.current);
          customRouteAnimRef.current = null;
        }
        customWaypointsRef.current.forEach((m) => m.remove());
        customWaypointsRef.current = [];
        if (!map) return;
        const src = map.getSource('custom-route-source') as maplibregl.GeoJSONSource;
        if (src) {
          src.setData({ type: 'FeatureCollection', features: [] });
        }
      },

      // 3D Cinematic Orbit around a Landmark
      orbitAroundTarget: (lat: number, lng: number) => {
        const map = mapRef.current;
        if (!map) return;
        if (orbitAnimRef.current) {
          cancelAnimationFrame(orbitAnimRef.current);
          orbitAnimRef.current = null;
        }

        let bearing = map.getBearing();
        let frames = 0;
        const maxFrames = 220;
        const bearingStep = 360 / maxFrames;

        const orbit = () => {
          if (!mapRef.current) return;
          bearing += bearingStep;
          mapRef.current.setBearing(bearing);
          frames += 1;
          if (frames < maxFrames) {
            orbitAnimRef.current = requestAnimationFrame(orbit);
          }
        };

        map.flyTo({
          center: [lng, lat],
          zoom: 15.6,
          pitch: 58,
          duration: 1400,
        });

        setTimeout(() => {
          orbitAnimRef.current = requestAnimationFrame(orbit);
        }, 1400);
      },

      // Toggle Ambient 3D Camera Drift
      toggleAmbientDrift: () => {
        isDriftEnabledRef.current = !isDriftEnabledRef.current;
        if (!isDriftEnabledRef.current) {
          if (driftAnimRef.current) {
            cancelAnimationFrame(driftAnimRef.current);
            driftAnimRef.current = null;
          }
          setIsDriftActive(false);
          return false;
        } else {
          startAmbientDrift();
          return true;
        }
      },

      // Fullscreen Mode Toggle
      toggleFullscreen: () => {
        const target = wrapperRef.current || containerRef.current;
        if (!target) return;
        if (document.fullscreenElement) {
          document.exitFullscreen().catch(() => {});
        } else {
          target.requestFullscreen().catch(() => {});
        }
      },

      // GTA On-Screen & Keyboard Camera Handlers
      rotateLeft: () => {
        if (isModelMode && threeTerrainRef.current) {
          threeTerrainRef.current.rotateLeft();
          return;
        }
        const m = mapRef.current;
        if (!m) return;
        m.easeTo({ bearing: m.getBearing() - 25, duration: 250 });
      },

      rotateRight: () => {
        if (isModelMode && threeTerrainRef.current) {
          threeTerrainRef.current.rotateRight();
          return;
        }
        const m = mapRef.current;
        if (!m) return;
        m.easeTo({ bearing: m.getBearing() + 25, duration: 250 });
      },

      pitchUp: () => {
        if (isModelMode && threeTerrainRef.current) {
          threeTerrainRef.current.pitchUp();
          return;
        }
        const m = mapRef.current;
        if (!m) return;
        m.easeTo({ pitch: Math.min(75, m.getPitch() + 15), duration: 250 });
      },

      pitchDown: () => {
        if (isModelMode && threeTerrainRef.current) {
          threeTerrainRef.current.pitchDown();
          return;
        }
        const m = mapRef.current;
        if (!m) return;
        m.easeTo({ pitch: Math.max(0, m.getPitch() - 15), duration: 250 });
      },

      resetNorth: () => {
        if (isModelMode && threeTerrainRef.current) {
          threeTerrainRef.current.resetNorth();
          return;
        }
        const m = mapRef.current;
        if (!m) return;
        m.easeTo({ bearing: 0, duration: 350 });
      },

      // Set Dual-Layered Glowing GPS Waypoint Navigation Line (Supports Real Road Coordinates)
      setGtaWaypointRoute: (startOrCoords: [number, number] | [number, number][], endOrIsReal?: [number, number] | boolean, isRealParam?: boolean) => {
        const m = mapRef.current;
        if (!m) return;

        let coords: [number, number][] = [];
        let isReal = true;

        if (Array.isArray(startOrCoords) && Array.isArray(startOrCoords[0])) {
          coords = startOrCoords as [number, number][];
          isReal = endOrIsReal !== false;
        } else if (Array.isArray(startOrCoords) && Array.isArray(endOrIsReal)) {
          coords = generateCurvedPath(startOrCoords as [number, number], endOrIsReal as [number, number], 40);
          isReal = isRealParam !== false;
        }

        const src = m.getSource('gta-waypoint-source') as maplibregl.GeoJSONSource;
        if (src) {
          src.setData({
            type: 'FeatureCollection',
            features: [
              {
                type: 'Feature',
                geometry: {
                  type: 'LineString',
                  coordinates: coords,
                },
                properties: { isRealRoad: isReal },
              },
            ],
          });
        }
      },

      clearGtaWaypointRoute: () => {
        const m = mapRef.current;
        if (!m) return;
        const src = m.getSource('gta-waypoint-source') as maplibregl.GeoJSONSource;
        if (src) {
          src.setData({
            type: 'FeatureCollection',
            features: [],
          });
        }
      },

      fitRouteBounds: (coords: [number, number][]) => {
        const m = mapRef.current;
        if (!m || !coords || coords.length === 0) return;
        const bounds = new maplibregl.LngLatBounds();
        coords.forEach((c) => bounds.extend(c));
        m.fitBounds(bounds, {
          padding: { top: 90, bottom: 220, left: 60, right: 60 },
          duration: 1400,
          pitch: 50,
          maxZoom: 15.5,
        });
      },

      // Real Device GPS Location & Accuracy Circle Presentation
      setUserGpsLocation: (pos: { latitude: number; longitude: number; accuracyMeters?: number; heading?: number } | null) => {
        const m = mapRef.current;
        if (!m) return;
        deviceGpsPosRef.current = pos;

        const src = m.getSource('user-gps-accuracy-source') as maplibregl.GeoJSONSource;
        if (!pos) {
          if (src) src.setData({ type: 'FeatureCollection', features: [] });
          if (deviceGpsMarkerRef.current) {
            deviceGpsMarkerRef.current.remove();
            deviceGpsMarkerRef.current = null;
          }
          return;
        }

        // 1. Update Real Accuracy Circle
        if (src) {
          const acc = pos.accuracyMeters && pos.accuracyMeters > 0 ? Math.min(300, pos.accuracyMeters) : 25;
          const circleFeature = createAccuracyCircleGeoJson(pos.longitude, pos.latitude, acc);
          src.setData({
            type: 'FeatureCollection',
            features: [circleFeature],
          });
        }

        // 2. Update Device GPS Marker
        if (!deviceGpsMarkerRef.current) {
          const el = document.createElement('div');
          el.className = 'relative flex items-center justify-center cursor-pointer select-none z-40';
          el.innerHTML = `
            <span class="absolute inline-flex h-12 w-12 rounded-full bg-sky-400/30 animate-ping"></span>
            <span class="absolute inline-flex h-8 w-8 rounded-full bg-sky-500/40 border border-sky-300"></span>
            <div class="relative w-5 h-5 rounded-full bg-sky-500 border-2 border-white shadow-[0_0_15px_rgba(14,220,233,0.95)] flex items-center justify-center">
              <div class="w-1.5 h-1.5 rounded-full bg-white"></div>
            </div>
            <div class="absolute -bottom-5 px-2 py-0.5 rounded bg-black/90 border border-sky-400/60 text-[8px] font-mono font-black text-sky-300 tracking-wider whitespace-nowrap shadow-xl">
              YOUR REAL GPS
            </div>
          `;
          const marker = new maplibregl.Marker({ element: el, anchor: 'center' })
            .setLngLat([pos.longitude, pos.latitude])
            .addTo(m);
          deviceGpsMarkerRef.current = marker;
        } else {
          deviceGpsMarkerRef.current.setLngLat([pos.longitude, pos.latitude]);
        }
      },

      getUserGpsLocation: () => {
        return deviceGpsPosRef.current;
      },

      // 3D Destination Beacon Marker
      setWaypointBeacon: (place: ExperiencePlace | null) => {
        const m = mapRef.current;
        if (!m) return;
        if (!place) {
          if (waypointBeaconMarkerRef.current) {
            waypointBeaconMarkerRef.current.remove();
            waypointBeaconMarkerRef.current = null;
          }
          return;
        }

        if (!waypointBeaconMarkerRef.current) {
          const el = document.createElement('div');
          el.className = 'relative flex flex-col items-center pointer-events-none z-30 select-none';
          el.innerHTML = `
            <!-- Vertical 3D Laser Drop Beam -->
            <div class="w-0.5 h-20 bg-gradient-to-t from-cyan-400 to-transparent opacity-90 drop-shadow-[0_0_8px_rgba(6,182,212,1)]"></div>
            <!-- Destination Target Rings -->
            <div class="relative -mt-2 flex items-center justify-center">
              <span class="absolute w-12 h-12 rounded-full border-2 border-cyan-400 opacity-75 animate-ping"></span>
              <span class="w-7 h-7 rounded-full bg-cyan-950/90 border-2 border-cyan-400 shadow-[0_0_20px_rgba(6,182,212,0.9)] flex items-center justify-center text-cyan-300">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3">
                  <circle cx="12" cy="12" r="10"/>
                  <circle cx="12" cy="12" r="3"/>
                </svg>
              </span>
            </div>
            <!-- Destination Callout -->
            <div class="mt-1 px-2.5 py-0.5 rounded-full bg-black/90 border border-cyan-400/70 text-[9px] font-mono font-black text-cyan-300 tracking-wider shadow-2xl backdrop-blur-md truncate max-w-[140px]">
              ${place.name}
            </div>
          `;
          const marker = new maplibregl.Marker({ element: el, anchor: 'bottom' })
            .setLngLat([place.longitude, place.latitude])
            .addTo(m);
          waypointBeaconMarkerRef.current = marker;
        } else {
          waypointBeaconMarkerRef.current.setLngLat([place.longitude, place.latitude]);
        }
      },

      // GTA 5-Mode Camera Director
      setCameraMode: (mode: CameraModeKey, targetPlace?: ExperiencePlace | null) => {
        const m = mapRef.current;
        if (!m) return;

        // Cancel any active orbit loop if leaving cinematic mode
        if (mode !== 'cinematic' && orbitAnimRef.current) {
          cancelAnimationFrame(orbitAnimRef.current);
          orbitAnimRef.current = null;
        }

        switch (mode) {
          case 'world':
            // Wide aerial overview of entire Pune District
            m.flyTo({
              center: DEFAULT_CENTER,
              zoom: 9.3,
              pitch: 42,
              bearing: -15,
              duration: 1600,
              essential: true,
            });
            break;

          case 'explorer':
            // Angled 3D view for open-world exploration
            m.flyTo({
              zoom: 12.4,
              pitch: 62,
              bearing: -25,
              duration: 1200,
              essential: true,
            });
            break;

          case 'destination':
            // Close camera focused on landmark
            if (targetPlace) {
              m.flyTo({
                center: [targetPlace.longitude, targetPlace.latitude],
                zoom: 15.6,
                pitch: 66,
                bearing: -35,
                duration: 1600,
                essential: true,
              });
            } else if (selectedPlace) {
              m.flyTo({
                center: [selectedPlace.longitude, selectedPlace.latitude],
                zoom: 15.6,
                pitch: 66,
                bearing: -35,
                duration: 1600,
                essential: true,
              });
            } else {
              m.flyTo({
                zoom: 14.5,
                pitch: 65,
                bearing: -30,
                duration: 1200,
              });
            }
            break;

          case 'cinematic':
            // Continuous 360° circular orbit flyover
            const lat = targetPlace?.latitude || selectedPlace?.latitude || m.getCenter().lat;
            const lng = targetPlace?.longitude || selectedPlace?.longitude || m.getCenter().lng;
            m.flyTo({
              center: [lng, lat],
              zoom: 15.4,
              pitch: 64,
              duration: 1400,
            });
            setTimeout(() => {
              let curBearing = m.getBearing();
              const loop = () => {
                if (!mapRef.current) return;
                curBearing = (curBearing + 0.18) % 360;
                mapRef.current.setBearing(curBearing);
                orbitAnimRef.current = requestAnimationFrame(loop);
              };
              orbitAnimRef.current = requestAnimationFrame(loop);
            }, 1400);
            break;

          case 'navigation':
            // Route-following camera angled towards destination
            if (targetPlace) {
              const dLat = targetPlace.latitude - m.getCenter().lat;
              const dLng = targetPlace.longitude - m.getCenter().lng;
              const angleRad = Math.atan2(dLng, dLat);
              const bearingDeg = (angleRad * 180) / Math.PI;
              m.flyTo({
                zoom: 14.2,
                pitch: 68,
                bearing: bearingDeg,
                duration: 1500,
                essential: true,
              });
            } else {
              m.flyTo({
                pitch: 68,
                duration: 800,
              });
            }
            break;
        }
      },

      // Virtual Explorer Position & Teleportation
      getExplorerPosition: () => {
        return explorerPosRef.current;
      },

      setExplorerPosition: (lng: number, lat: number) => {
        const m = mapRef.current;
        if (!m) return;
        initOrUpdateVirtualExplorer(m, lng, lat, m.getBearing());
      },

      teleportExplorerToPlace: (place: ExperiencePlace) => {
        const m = mapRef.current;
        if (!m) return;
        initOrUpdateVirtualExplorer(m, place.longitude, place.latitude, m.getBearing());
        m.flyTo({
          center: [place.longitude, place.latitude],
          zoom: 14.8,
          pitch: 58,
          duration: 1200,
        });
      },

      // Opening Cinematic Fly-In from Maharashtra overview to Pune District
      playIntroFlyIn: () => {
        const map = mapRef.current;
        if (!map) return;
        map.jumpTo({
          center: [73.8567, 18.5204],
          zoom: 7.0,
          pitch: 0,
          bearing: 0,
        });

        setTimeout(() => {
          map.flyTo({
            center: DEFAULT_CENTER,
            zoom: DEFAULT_ZOOM,
            pitch: DEFAULT_PITCH,
            bearing: DEFAULT_BEARING,
            duration: 2400,
            essential: true,
          });
        }, 300);
      },

      // AAA Cinematic Camera Suite
      stopCinematicSequence: () => {
        if (cinematicCancelRef.current) {
          cinematicCancelRef.current();
          cinematicCancelRef.current = null;
        }
        cinematicTimerRef.current.forEach((t) => clearTimeout(t));
        cinematicTimerRef.current = [];
        if (orbitAnimRef.current) {
          cancelAnimationFrame(orbitAnimRef.current);
          orbitAnimRef.current = null;
        }
        cinematicActiveRef.current = false;
        onCinematicStateChange?.(false);
      },

      isCinematicActive: () => {
        return cinematicActiveRef.current;
      },

      playDistrictIntro: (onComplete?: () => void) => {
        const map = mapRef.current;
        if (!map) return;
        if (cinematicCancelRef.current) cinematicCancelRef.current();
        cinematicTimerRef.current.forEach((t) => clearTimeout(t));
        cinematicTimerRef.current = [];

        cinematicActiveRef.current = true;
        onCinematicStateChange?.(true);

        map.jumpTo({
          center: [73.35, 18.25],
          zoom: 8.2,
          pitch: 45,
          bearing: 40,
        });

        const t1 = setTimeout(() => {
          map.flyTo({
            center: [73.75, 18.44],
            zoom: 10.5,
            pitch: 60,
            bearing: 15,
            duration: 3000,
            essential: true,
          });
        }, 250);
        cinematicTimerRef.current.push(t1);

        const t2 = setTimeout(() => {
          map.flyTo({
            center: DEFAULT_CENTER,
            zoom: DEFAULT_ZOOM,
            pitch: DEFAULT_PITCH,
            bearing: DEFAULT_BEARING,
            duration: 2500,
            essential: true,
          });
        }, 3400);
        cinematicTimerRef.current.push(t2);

        const t3 = setTimeout(() => {
          cinematicActiveRef.current = false;
          onCinematicStateChange?.(false);
          onComplete?.();
        }, 6100);
        cinematicTimerRef.current.push(t3);

        cinematicCancelRef.current = () => {
          map.stop();
        };
      },

      playCityFlyover: (onComplete?: () => void) => {
        const map = mapRef.current;
        if (!map) return;
        if (cinematicCancelRef.current) cinematicCancelRef.current();
        cinematicTimerRef.current.forEach((t) => clearTimeout(t));
        cinematicTimerRef.current = [];

        cinematicActiveRef.current = true;
        onCinematicStateChange?.(true);

        // Stop 1: Sangam Bridge (Mula-Mutha confluence)
        map.flyTo({
          center: [73.8647, 18.5303],
          zoom: 14.6,
          pitch: 62,
          bearing: 220,
          duration: 2400,
          essential: true,
        });

        // Stop 2: Shaniwar Wada
        const t1 = setTimeout(() => {
          map.flyTo({
            center: [73.8553, 18.5196],
            zoom: 15.8,
            pitch: 68,
            bearing: 195,
            duration: 2600,
            essential: true,
          });
        }, 2600);
        cinematicTimerRef.current.push(t1);

        // Stop 3: Lal Mahal & Dagdusheth
        const t2 = setTimeout(() => {
          map.flyTo({
            center: [73.8570, 18.5178],
            zoom: 16.2,
            pitch: 65,
            bearing: 245,
            duration: 2400,
            essential: true,
          });
        }, 5400);
        cinematicTimerRef.current.push(t2);

        // Stop 4: Parvati Hill Vantage
        const t3 = setTimeout(() => {
          map.flyTo({
            center: [73.8478, 18.4962],
            zoom: 14.2,
            pitch: 58,
            bearing: -25,
            duration: 2800,
            essential: true,
          });
        }, 8000);
        cinematicTimerRef.current.push(t3);

        const t4 = setTimeout(() => {
          cinematicActiveRef.current = false;
          onCinematicStateChange?.(false);
          onComplete?.();
        }, 11000);
        cinematicTimerRef.current.push(t4);

        cinematicCancelRef.current = () => {
          map.stop();
        };
      },

      playDestinationArrival: (place: ExperiencePlace, onComplete?: () => void) => {
        const map = mapRef.current;
        if (!map) return;
        if (cinematicCancelRef.current) cinematicCancelRef.current();
        cinematicTimerRef.current.forEach((t) => clearTimeout(t));
        cinematicTimerRef.current = [];

        cinematicActiveRef.current = true;
        onCinematicStateChange?.(true);

        const curBearing = map.getBearing();
        map.flyTo({
          center: [place.longitude, place.latitude],
          zoom: 15.6,
          pitch: 66,
          bearing: (curBearing + 35) % 360,
          duration: 2400,
          essential: true,
        });

        const t1 = setTimeout(() => {
          let startBearing = map.getBearing();
          let steps = 0;
          const maxSteps = 220;
          const orbitSweep = () => {
            if (!mapRef.current || !cinematicActiveRef.current) return;
            steps++;
            startBearing = (startBearing + 0.25) % 360;
            mapRef.current.setBearing(startBearing);
            if (steps < maxSteps) {
              orbitAnimRef.current = requestAnimationFrame(orbitSweep);
            } else {
              cinematicActiveRef.current = false;
              onCinematicStateChange?.(false);
              onComplete?.();
            }
          };
          orbitAnimRef.current = requestAnimationFrame(orbitSweep);
        }, 2500);
        cinematicTimerRef.current.push(t1);

        cinematicCancelRef.current = () => {
          map.stop();
        };
      },

      playMissionIntro: (stops: ExperiencePlace[], onComplete?: () => void) => {
        const map = mapRef.current;
        if (!map || stops.length === 0) return;
        if (cinematicCancelRef.current) cinematicCancelRef.current();
        cinematicTimerRef.current.forEach((t) => clearTimeout(t));
        cinematicTimerRef.current = [];

        cinematicActiveRef.current = true;
        onCinematicStateChange?.(true);

        const first = stops[0];
        map.flyTo({
          center: [first.longitude, first.latitude],
          zoom: 14.5,
          pitch: 64,
          bearing: -20,
          duration: 2000,
          essential: true,
        });

        if (stops.length > 1) {
          const second = stops[1];
          const t1 = setTimeout(() => {
            map.flyTo({
              center: [second.longitude, second.latitude],
              zoom: 13.8,
              pitch: 60,
              bearing: 45,
              duration: 2500,
              essential: true,
            });
          }, 2200);
          cinematicTimerRef.current.push(t1);

          const t2 = setTimeout(() => {
            map.flyTo({
              center: [first.longitude, first.latitude],
              zoom: 14.5,
              pitch: 64,
              bearing: -20,
              duration: 2000,
              essential: true,
            });
          }, 4900);
          cinematicTimerRef.current.push(t2);

          const t3 = setTimeout(() => {
            cinematicActiveRef.current = false;
            onCinematicStateChange?.(false);
            onComplete?.();
          }, 7100);
          cinematicTimerRef.current.push(t3);
        } else {
          const t = setTimeout(() => {
            cinematicActiveRef.current = false;
            onCinematicStateChange?.(false);
            onComplete?.();
          }, 2200);
          cinematicTimerRef.current.push(t);
        }

        cinematicCancelRef.current = () => {
          map.stop();
        };
      },

      playMissionCompletion: (stops: ExperiencePlace[], onComplete?: () => void) => {
        const map = mapRef.current;
        if (!map) return;
        if (cinematicCancelRef.current) cinematicCancelRef.current();
        cinematicTimerRef.current.forEach((t) => clearTimeout(t));
        cinematicTimerRef.current = [];

        cinematicActiveRef.current = true;
        onCinematicStateChange?.(true);

        map.flyTo({
          center: DEFAULT_CENTER,
          zoom: 10.2,
          pitch: 55,
          bearing: -10,
          duration: 2500,
          essential: true,
        });

        const t1 = setTimeout(() => {
          let curB = map.getBearing();
          let ticks = 0;
          const victorySpin = () => {
            if (!mapRef.current || !cinematicActiveRef.current) return;
            ticks++;
            curB = (curB + 0.35) % 360;
            mapRef.current.setBearing(curB);
            if (ticks < 220) {
              orbitAnimRef.current = requestAnimationFrame(victorySpin);
            } else {
              cinematicActiveRef.current = false;
              onCinematicStateChange?.(false);
              onComplete?.();
            }
          };
          orbitAnimRef.current = requestAnimationFrame(victorySpin);
        }, 2600);
        cinematicTimerRef.current.push(t1);

        cinematicCancelRef.current = () => {
          map.stop();
        };
      },
    }));

    // Time-of-Day atmospheric overlay class
    const todOverlayClass =
      timeOfDay === 'sunset' || timeOfDay === 'morning'
        ? 'tod-overlay-sunset'
        : timeOfDay === 'golden'
        ? 'tod-overlay-golden'
        : timeOfDay === 'night'
        ? 'tod-overlay-night'
        : 'tod-overlay-day';

    if (isWebGlUnsupported) {
      return (
        <div ref={wrapperRef} className="relative w-full h-full min-h-[580px] bg-zinc-950 flex flex-col items-center justify-center p-8 text-center text-white select-none">
          <div className="w-16 h-16 rounded-3xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-center text-amber-400 mb-4 shadow-2xl">
            <svg viewBox="0 0 24 24" className="w-8 h-8 fill-none stroke-current stroke-2">
              <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v3.75m9-.75a9 9 0 11-18 0 9 9 0 0118 0zm-9 3.75h.008v.008H12v-.008z" />
            </svg>
          </div>
          <h3 className="text-lg font-black text-white tracking-wide uppercase font-mono mb-2">
            {lang === 'mr' ? 'WebGL 3D ॲक्सिलेरेशन अनुपलब्ध' : 'WebGL 3D Acceleration Unavailable'}
          </h3>
          <p className="text-xs text-white/60 max-w-md mb-6 leading-relaxed">
            {lang === 'mr'
              ? 'आपल्या ब्राउझर किंवा डिव्हाइसवर हार्डवेअर WebGL सुरू नाही. तरीही आपण सर्व १९२ पुणे गंतव्यस्थाने डायरेक्टरी टेबलद्वारे एक्सप्लोर करू शकता.'
              : 'Your browser or device does not currently have hardware-accelerated WebGL enabled. You can still explore all 192 Pune landmarks via the directory list.'}
          </p>
          <div className="px-4 py-2 rounded-xl bg-white/5 border border-white/10 text-xs font-mono text-emerald-400">
            {lang === 'mr' ? 'टीप: 3D नकाशेसाठी ब्राउझर सेटिंग्जमध्ये हार्डवेअर ॲक्सिलेरेशन सुरू करा.' : 'Tip: Enable hardware acceleration in browser settings to experience the 3D open world.'}
          </div>
        </div>
      );
    }

    return (
      <div ref={wrapperRef} className="relative w-full h-full min-h-[580px] bg-zinc-950 overflow-hidden select-none">
        {/* Real 3D Copernicus/SRTM DEM Terrain Model (when 3D MODEL mode is active) */}
        {isModelMode && (
          <div className="absolute inset-0 z-10">
            <Pune3DTerrainModel
              ref={threeTerrainRef}
              layerState={layerState}
              timeOfDay={timeOfDay}
              selectedPlace={selectedPlace}
              selectedTalukaId={selectedTaluka !== 'all' ? selectedTaluka : null}
              filteredPlaces={modelFilteredPlaces}
              onSelectPlace={onPlaceSelect}
              onTalukaSelect={(t) => {
                if (t) onTalukaSelect?.(t.id);
              }}
              onTalukaHover={(t, pos) => {
                if (t && pos) {
                  onTalukaHover?.({ talukaId: t.id, x: pos.x, y: pos.y });
                } else {
                  onTalukaHover?.(null);
                }
              }}
            />
          </div>
        )}

        {/* Real Satellite / Topo / Dark Canvas */}
        <div ref={containerRef} className={isModelMode ? 'w-full h-full opacity-0 pointer-events-none' : 'w-full h-full'} />

        {/* Time-of-Day Atmospheric Filter */}
        <div className={`absolute inset-0 pointer-events-none z-10 transition-colors duration-1000 ${todOverlayClass}`} />

        {/* Subtle Ambient Drift Indicator in bottom corner */}
        {isDriftActive && (
          <div className="absolute bottom-4 left-4 z-20 pointer-events-none flex items-center gap-2 px-3 py-1.5 rounded-full bg-black/75 backdrop-blur-md border border-emerald-500/30 text-[10px] font-mono text-emerald-300 shadow-xl">
            <span className="w-2 h-2 rounded-full bg-emerald-400 animate-ping" />
            <span>CINEMATIC 3D DRIFT ACTIVE</span>
          </div>
        )}
      </div>
    );
  }
);

export default LivePuneDistrictMap;
