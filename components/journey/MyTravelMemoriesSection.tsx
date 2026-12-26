'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Download,
  ImagePlus,
  RefreshCw,
  Save,
  Trash2,
  ZoomIn,
  Calendar,
  MapPin,
  Layers,
  Sparkles,
  RotateCw,
  Sliders,
  Undo2,
  Redo2,
  ArrowUp,
  ArrowDown,
  Wand2,
} from 'lucide-react';
import type { DestinationVisitRecord } from '@/lib/memoryAlbumStorage';
import {
  groupVisitsByDay,
  groupVisitsByMonth,
  groupVisitsByYear,
  toKolkataDateKey,
  type PlaceSummaryInput,
} from '@/lib/memories/grouping';
import { compressAndStripMetadata } from '@/lib/memories/imagePrivacy';
import { getPlaceTheme } from '@/lib/memories/placeThemes';
import { exportCanvasToBlob, render, type MemoryRenderData } from '@/lib/memories/renderer';
import {
  deleteUserMemory,
  listUserMemories,
  listUserMemoryPhotos,
  saveUserMemory,
  saveUserMemoryPhoto,
} from '@/lib/memories/storage';
import { computeMemorySuggestions, type MemorySuggestion } from '@/lib/memories/suggestions';
import {
  MEMORY_SIZES,
  type MemoryCategory,
  type MemoryFilterPreset,
  type MemoryFrameStyle,
  type MemoryPhotoRecord,
  type MemoryRecord,
  type MemoryRenderSettings,
  type MemorySizeKey,
} from '@/lib/memories/types';

interface MyTravelMemoriesSectionProps {
  userId?: string | null;
  visits: DestinationVisitRecord[];
  allPlaces: PlaceSummaryInput[];
  isMr?: boolean;
}

const TAB_ORDER: Array<{ key: MemoryCategory; label: string; labelMr: string }> = [
  { key: 'place', label: 'Place', labelMr: 'ठिकाण' },
  { key: 'day_trip', label: 'Day trip', labelMr: 'एकदिवसीय सहल' },
  { key: 'monthly', label: 'Monthly', labelMr: 'मासिक' },
  { key: 'yearly', label: 'Yearly', labelMr: 'वार्षिक' },
];

const CURATED_ACCENTS = [
  { label: 'Ochre', color: '#B45309' },
  { label: 'Emerald', color: '#047857' },
  { label: 'Crimson', color: '#991B1B' },
  { label: 'Cerulean', color: '#0369A1' },
  { label: 'Gold', color: '#D97706' },
  { label: 'Basalt', color: '#475569' },
];

const FILTER_PRESETS: Array<{ key: MemoryFilterPreset; label: string }> = [
  { key: 'none', label: 'Original' },
  { key: 'sahyadri', label: 'Sahyadri' },
  { key: 'vintage', label: 'Vintage' },
  { key: 'golden', label: 'Golden' },
  { key: 'monochrome', label: 'B&W' },
  { key: 'vivid', label: 'Vivid' },
];

const FRAME_STYLES: Array<{ key: MemoryFrameStyle; label: string }> = [
  { key: 'minimal', label: 'Minimal' },
  { key: 'editorial', label: 'Editorial' },
  { key: 'polaroid', label: 'Polaroid' },
  { key: 'stamp', label: 'Stamp' },
  { key: 'none', label: 'None' },
];

export default function MyTravelMemoriesSection({
  userId,
  visits,
  allPlaces,
  isMr = false,
}: MyTravelMemoriesSectionProps) {
  const effectiveUserId = userId || 'guest';

  const [activeCategory, setActiveCategory] = useState<MemoryCategory>('place');
  const [sizeKey, setSizeKey] = useState<MemorySizeKey>('portrait');

  // Selection keys per tab
  const [selectedSlug, setSelectedSlug] = useState<string>(
    allPlaces[0]?.slug || 'sinhagad-fort'
  );
  const [selectedDayKey, setSelectedDayKey] = useState<string>('');
  const currentYear = new Date().getFullYear();
  const currentMonth = new Date().getMonth() + 1;
  const [selectedYear, setSelectedYear] = useState<number>(currentYear);
  const [selectedMonth, setSelectedMonth] = useState<number>(currentMonth);

  // Stored user photos & saved memories
  const [userPhotos, setUserPhotos] = useState<MemoryPhotoRecord[]>([]);
  const [savedMemories, setSavedMemories] = useState<MemoryRecord[]>([]);
  const [loadingData, setLoadingData] = useState<boolean>(true);
  const [rendering, setRendering] = useState<boolean>(false);
  const [statusMessage, setStatusMessage] = useState<string>('');
  const [errorMessage, setErrorMessage] = useState<string>('');

  // Editor settings (display-only; never modifies visit records)
  const activeTheme = useMemo(() => getPlaceTheme(selectedSlug), [selectedSlug]);
  const [settings, setSettings] = useState<MemoryRenderSettings>({
    customTitle: '',
    customDateText: '',
    customCaption: '',
    textPosition: 'bottom',
    fontChoice: 'editorial',
    accentColor: '#047857',
    paperTone: 'ivory',
    photoCrop: { x: 0, y: 0, zoom: 1 },
    collageSeed: 0,
    brightness: 100,
    contrast: 100,
    saturation: 100,
    warmth: 0,
    exposure: 0,
    rotation: 0,
    filterPreset: 'none',
    frameStyle: 'minimal',
  });
  const [undoStack, setUndoStack] = useState<MemoryRenderSettings[]>([]);
  const [redoStack, setRedoStack] = useState<MemoryRenderSettings[]>([]);
  const [showAdjustments, setShowAdjustments] = useState<boolean>(false);

  const applyStudioChange = (updater: (prev: MemoryRenderSettings) => MemoryRenderSettings) => {
    setSettings((prev) => {
      const next = updater(prev);
      setUndoStack((stack) => [...stack.slice(-19), prev]);
      setRedoStack([]);
      return next;
    });
  };

  const handleUndo = () => {
    setUndoStack((stack) => {
      if (stack.length === 0) return stack;
      const previous = stack[stack.length - 1];
      setRedoStack((r) => [...r.slice(-19), settings]);
      setSettings(previous);
      return stack.slice(0, -1);
    });
  };

  const handleRedo = () => {
    setRedoStack((stack) => {
      if (stack.length === 0) return stack;
      const next = stack[stack.length - 1];
      setUndoStack((u) => [...u.slice(-19), settings]);
      setSettings(next);
      return stack.slice(0, -1);
    });
  };

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const draggingRef = useRef<{ startX: number; startY: number; origX: number; origY: number } | null>(null);

  // Load owner-scoped photos & saved memories
  useEffect(() => {
    let cancelled = false;
    setLoadingData(true);
    Promise.all([
      listUserMemoryPhotos(effectiveUserId),
      listUserMemories(effectiveUserId),
    ])
      .then(([photos, mems]) => {
        if (cancelled) return;
        setUserPhotos(photos);
        setSavedMemories(mems);
      })
      .catch(() => {
        if (!cancelled) setErrorMessage('Could not load saved travel memories.');
      })
      .finally(() => {
        if (!cancelled) setLoadingData(false);
      });
    return () => {
      cancelled = true;
    };
  }, [effectiveUserId]);

  const dayGroups = useMemo(
    () => groupVisitsByDay(visits, allPlaces, userPhotos),
    [visits, allPlaces, userPhotos]
  );

  useEffect(() => {
    if (!selectedDayKey && dayGroups.length > 0) {
      setSelectedDayKey(dayGroups[0].dateKey);
    }
  }, [dayGroups, selectedDayKey]);

  const monthlyGroup = useMemo(
    () => groupVisitsByMonth(visits, allPlaces, userPhotos, selectedYear, selectedMonth),
    [visits, allPlaces, userPhotos, selectedYear, selectedMonth]
  );

  const yearlyGroup = useMemo(
    () => groupVisitsByYear(visits, allPlaces, userPhotos, selectedYear),
    [visits, allPlaces, userPhotos, selectedYear]
  );

  const selectedPlace = useMemo(
    () => allPlaces.find((p) => p.slug === selectedSlug) || allPlaces[0],
    [allPlaces, selectedSlug]
  );

  const periodKey = useMemo(() => {
    if (activeCategory === 'place') return `place:${selectedSlug}`;
    if (activeCategory === 'day_trip') return selectedDayKey || toKolkataDateKey();
    if (activeCategory === 'monthly') {
      return `${selectedYear}-${String(selectedMonth).padStart(2, '0')}`;
    }
    return String(selectedYear);
  }, [activeCategory, selectedSlug, selectedDayKey, selectedYear, selectedMonth]);

  // Restore saved memory settings when switching tabs/periods
  useEffect(() => {
    const existing = savedMemories.find(
      (m) => m.category === activeCategory && m.period_key === periodKey
    );
    if (existing?.settings) {
      setSettings(existing.settings);
    } else {
      setSettings((prev) => ({
        ...prev,
        customTitle: '',
        customDateText: '',
        accentColor: activeCategory === 'place' ? activeTheme.palette.accent : '#047857',
        photoCrop: { x: 0, y: 0, zoom: 1 },
      }));
    }
  }, [activeCategory, periodKey, savedMemories, activeTheme]);

  // Build render payload
  const renderData: MemoryRenderData = useMemo(() => {
    if (activeCategory === 'place') {
      const slug = selectedPlace?.slug || selectedSlug;
      const visitForPlace = visits.find((v) => (v.placeSlug || v.placeId) === slug);
      const userPhoto = userPhotos.find((p) => p.destination_id === slug);
      const visitDateText = visitForPlace
        ? toKolkataDateKey(visitForPlace.visitedDate || visitForPlace.visitDate || visitForPlace.createdAt)
        : 'Pune Field Archive';
      return {
        kind: 'place',
        payload: {
          placeName: selectedPlace?.name || slug,
          locationText: selectedPlace?.address || 'Pune, Maharashtra',
          visitDateText,
          photoUrl: userPhoto?.data_url || selectedPlace?.image_url || null,
          photoCredit: userPhoto ? 'Your Photo' : 'Explore Pune Archive',
          theme: getPlaceTheme(slug),
        },
      };
    }

    if (activeCategory === 'day_trip') {
      const group = dayGroups.find((g) => g.dateKey === selectedDayKey) || {
        dateKey: selectedDayKey || toKolkataDateKey(),
        displayDate: selectedDayKey || 'No trips logged yet',
        totalPlaces: 0,
        stops: [],
      };
      const orderedStops = (() => {
        const order = settings.selectedPhotoIds;
        if (!order || order.length === 0) return group.stops;
        const byId = new Map(group.stops.map((s) => [s.visitId, s]));
        const picked = order.map((id) => byId.get(id)).filter((s): s is NonNullable<typeof s> => Boolean(s));
        const remaining = group.stops.filter((s) => !order.includes(s.visitId));
        return [...picked, ...remaining];
      })();
      return {
        kind: 'day_trip',
        payload: { ...group, stops: orderedStops, theme: activeTheme },
      };
    }

    if (activeCategory === 'monthly') {
      const orderedPhotos = (() => {
        const order = settings.selectedPhotoIds;
        if (!order || order.length === 0) return monthlyGroup.highlightPhotos;
        const bySlug = new Map(monthlyGroup.highlightPhotos.map((p) => [p.slug, p]));
        const picked = order.map((slug) => bySlug.get(slug)).filter((p): p is NonNullable<typeof p> => Boolean(p));
        const remaining = monthlyGroup.highlightPhotos.filter((p) => !order.includes(p.slug));
        return [...picked, ...remaining];
      })();
      return {
        kind: 'monthly',
        payload: { ...monthlyGroup, highlightPhotos: orderedPhotos, theme: activeTheme },
      };
    }

    return {
      kind: 'yearly',
      payload: { ...yearlyGroup, theme: activeTheme },
    };
  }, [
    activeCategory,
    selectedPlace,
    selectedSlug,
    visits,
    userPhotos,
    dayGroups,
    selectedDayKey,
    monthlyGroup,
    yearlyGroup,
    activeTheme,
    settings.selectedPhotoIds,
  ]);

  const suggestions = useMemo(
    () => computeMemorySuggestions(visits, userPhotos, allPlaces, isMr),
    [visits, userPhotos, allPlaces, isMr]
  );

  const handleApplySuggestion = (s: MemorySuggestion) => {
    setActiveCategory(s.category);
    if (s.slug) setSelectedSlug(s.slug);
    if (s.dayKey) setSelectedDayKey(s.dayKey);
    if (s.year) setSelectedYear(s.year);
    if (s.month) setSelectedMonth(s.month);
    setStatusMessage(s.title);
  };

  const moveCollageItem = (ids: string[], index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= ids.length) return;
    const next = [...ids];
    const [moved] = next.splice(index, 1);
    next.splice(target, 0, moved);
    applyStudioChange((prev) => ({ ...prev, selectedPhotoIds: next }));
  };

  // Single Canvas 2D render path for live preview
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dims = MEMORY_SIZES[sizeKey];
    canvas.width = dims.width;
    canvas.height = dims.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let cancelled = false;
    setRendering(true);
    render(ctx, activeCategory, renderData, settings, sizeKey)
      .catch(() => {
        if (!cancelled) setErrorMessage('Preview render failed.');
      })
      .finally(() => {
        if (!cancelled) setRendering(false);
      });

    return () => {
      cancelled = true;
    };
  }, [activeCategory, renderData, settings, sizeKey]);

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMessage('');
    setStatusMessage(isMr ? 'फोटो संकुचित करत आहे…' : 'Compressing & stripping location metadata…');
    try {
      const compressed = await compressAndStripMetadata(file);
      const visitDate =
        activeCategory === 'day_trip' && selectedDayKey
          ? selectedDayKey
          : toKolkataDateKey();
      const saved = await saveUserMemoryPhoto(effectiveUserId, {
        id: `mp_${Date.now()}`,
        destination_id: selectedSlug,
        visit_date: visitDate,
        storage_path: `${effectiveUserId}/${selectedSlug}_${Date.now()}.jpg`,
        data_url: compressed.dataUrl,
        crop: settings.photoCrop,
      });
      setUserPhotos((prev) => [saved, ...prev.filter((p) => p.id !== saved.id)]);
      setSettings((prev) => ({ ...prev, photoCrop: { x: 0, y: 0, zoom: 1 } }));
      setStatusMessage(isMr ? 'खाजगी फोटो जतन केला.' : 'Photo compressed (EXIF stripped) & saved privately.');
    } catch (err: any) {
      setErrorMessage(err?.message || 'Failed to process photo.');
      setStatusMessage('');
    } finally {
      e.target.value = '';
    }
  };

  const handleSaveMemory = async () => {
    setErrorMessage('');
    try {
      const saved = await saveUserMemory(effectiveUserId, {
        category: activeCategory,
        period_key: periodKey,
        destination_id: activeCategory === 'place' ? selectedSlug : null,
        settings,
      });
      setSavedMemories((prev) => [saved, ...prev.filter((m) => m.id !== saved.id)]);
      setStatusMessage(isMr ? 'स्मृती जतन केली!' : 'Memory composition saved.');
    } catch {
      setErrorMessage('Could not save memory.');
    }
  };

  const handleDeleteMemory = async () => {
    const existing = savedMemories.find(
      (m) => m.category === activeCategory && m.period_key === periodKey
    );
    if (existing) {
      await deleteUserMemory(effectiveUserId, existing.id);
      setSavedMemories((prev) => prev.filter((m) => m.id !== existing.id));
    }
    setSettings((prev) => ({
      ...prev,
      customTitle: '',
      customDateText: '',
      photoCrop: { x: 0, y: 0, zoom: 1 },
    }));
    setStatusMessage(isMr ? 'जतन केलेली रचना काढली.' : 'Saved composition reset & deleted.');
  };

  const handleDownload = async (format: 'png' | 'jpg') => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    setErrorMessage('');
    try {
      const ctx = canvas.getContext('2d');
      if (ctx) {
        await render(ctx, activeCategory, renderData, settings, sizeKey);
      }
      const blob = await exportCanvasToBlob(canvas, format);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `explore-pune-${activeCategory}-${periodKey.replace(/[^a-zA-Z0-9_-]/g, '-')}.${format}`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      setStatusMessage(`Exported ${format.toUpperCase()} (${MEMORY_SIZES[sizeKey].label}).`);
    } catch (err: any) {
      setErrorMessage(err?.message || 'Export failed.');
    }
  };

  return (
    <section
      aria-labelledby="travel-memories-heading"
      style={{
        background: 'var(--card)',
        border: '1px solid var(--line)',
        borderRadius: 18,
        padding: 20,
        marginBottom: 24,
        boxShadow: 'var(--shadow-sm)',
      }}
    >
      {/* Header */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: 12,
          marginBottom: 16,
        }}
      >
        <div>
          <h2
            id="travel-memories-heading"
            style={{ margin: 0, fontSize: 20, fontWeight: 800, color: 'var(--ink)', display: 'flex', alignItems: 'center', gap: 8 }}
          >
            <Sparkles size={18} style={{ color: 'var(--primary)' }} />
            <span>{isMr ? 'माझ्या प्रवास स्मृती (My Travel Memories)' : 'My Travel Memories'}</span>
          </h2>
          <p style={{ margin: '4px 0 0', fontSize: 13, color: 'var(--muted)' }}>
            {isMr
              ? 'खाजगी स्क्रॅपबुक पोस्टकार्ड्स तयार करा — फक्त तुम्ही पाहू व डाउनलोड करू शकता.'
              : 'Private scrapbook memory cards from your Pune visits. Drag to crop, style, save, and export as PNG or JPG.'}
          </p>
        </div>

        {/* Size Switcher */}
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }} role="group" aria-label="Export dimensions">
          {(Object.keys(MEMORY_SIZES) as MemorySizeKey[]).map((k) => (
            <button
              key={k}
              type="button"
              onClick={() => setSizeKey(k)}
              className={`btn ${sizeKey === k ? '' : 'outline'}`}
              style={{ padding: '6px 10px', fontSize: 12 }}
            >
              {MEMORY_SIZES[k].label}
            </button>
          ))}
        </div>
      </div>

      {/* Smart "Create My Memory Automatically" Suggestions */}
      {suggestions.length > 0 && (
        <div
          style={{
            marginBottom: 14,
            padding: '10px 12px',
            borderRadius: 12,
            background: 'var(--surface-secondary)',
            border: '1px solid var(--line)',
          }}
        >
          <div style={{ fontSize: 11.5, fontWeight: 800, color: 'var(--primary)', display: 'flex', alignItems: 'center', gap: 6, marginBottom: 8 }}>
            <Wand2 size={13} />
            <span>{isMr ? 'स्मार्ट सूचना (तुमच्या प्रवासावरून)' : 'Create My Memory Automatically'}</span>
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {suggestions.map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => handleApplySuggestion(s)}
                className="btn outline"
                style={{
                  padding: '6px 10px',
                  fontSize: 12,
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'flex-start',
                  textAlign: 'left',
                  gap: 1,
                }}
              >
                <span style={{ fontWeight: 700, color: 'var(--ink)' }}>{s.title}</span>
                <span style={{ fontSize: 10.5, color: 'var(--muted)' }}>{s.subtitle}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* 4 Memory Type Tabs (strict order: Place, Day trip, Monthly, Yearly) */}
      <div
        role="tablist"
        aria-label="Memory types"
        style={{
          display: 'flex',
          gap: 8,
          flexWrap: 'wrap',
          borderBottom: '1px solid var(--line)',
          paddingBottom: 12,
          marginBottom: 18,
        }}
      >
        {TAB_ORDER.map((tab) => {
          const active = activeCategory === tab.key;
          return (
            <button
              key={tab.key}
              role="tab"
              aria-selected={active}
              type="button"
              onClick={() => setActiveCategory(tab.key)}
              className={`btn ${active ? '' : 'outline'}`}
              style={{ padding: '8px 14px', fontSize: 13, fontWeight: 700 }}
            >
              {isMr ? tab.labelMr : tab.label}
            </button>
          );
        })}
      </div>

      {errorMessage && (
        <div
          role="alert"
          style={{
            padding: '10px 14px',
            borderRadius: 10,
            background: '#fef2f2',
            border: '1px solid #fecaca',
            color: '#991b1b',
            fontSize: 13,
            marginBottom: 14,
          }}
        >
          {errorMessage}
        </div>
      )}

      {statusMessage && (
        <div
          role="status"
          style={{
            padding: '8px 14px',
            borderRadius: 10,
            background: 'var(--primary-light)',
            border: '1px solid var(--primary-border)',
            color: 'var(--primary)',
            fontSize: 12.5,
            fontWeight: 700,
            marginBottom: 14,
          }}
        >
          {statusMessage}
        </div>
      )}

      {/* Main Split: Live Canvas Preview (Left) + Scrapbook Editor (Right) */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(290px, 1fr))',
          gap: 20,
          alignItems: 'start',
        }}
      >
        {/* Canvas Preview */}
        <div
          style={{
            background: 'var(--surface-secondary)',
            border: '1px solid var(--line)',
            borderRadius: 14,
            padding: 14,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: 10,
          }}
        >
          {loadingData ? (
            <div style={{ padding: 48, fontSize: 13, color: 'var(--muted)' }}>
              Loading travel memories…
            </div>
          ) : (
            <canvas
              ref={canvasRef}
              aria-label="Travel memory live preview"
              onPointerDown={(e) => {
                draggingRef.current = {
                  startX: e.clientX,
                  startY: e.clientY,
                  origX: settings.photoCrop.x,
                  origY: settings.photoCrop.y,
                };
              }}
              onPointerMove={(e) => {
                if (!draggingRef.current) return;
                const dx = (e.clientX - draggingRef.current.startX) / 140;
                const dy = (e.clientY - draggingRef.current.startY) / 140;
                setSettings((prev) => ({
                  ...prev,
                  photoCrop: {
                    ...prev.photoCrop,
                    x: Math.max(-1, Math.min(1, draggingRef.current!.origX + dx)),
                    y: Math.max(-1, Math.min(1, draggingRef.current!.origY + dy)),
                  },
                }));
              }}
              onPointerUp={() => {
                draggingRef.current = null;
              }}
              onPointerLeave={() => {
                draggingRef.current = null;
              }}
              style={{
                width: '100%',
                maxWidth: sizeKey === 'landscape' ? 540 : 400,
                height: 'auto',
                borderRadius: 10,
                boxShadow: '0 12px 28px rgba(15, 23, 42, 0.16)',
                cursor: activeCategory === 'place' ? 'grab' : 'default',
                touchAction: 'none',
              }}
            />
          )}

          <div style={{ fontSize: 11.5, color: 'var(--muted)' }}>
            {rendering
              ? 'Rendering preview…'
              : activeCategory === 'place'
                ? 'Tip: Drag directly on the card to reposition your photo.'
                : `${MEMORY_SIZES[sizeKey].width}×${MEMORY_SIZES[sizeKey].height}px live render`}
          </div>
        </div>

        {/* Editor Controls */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          {/* Category-Specific Picker */}
          {activeCategory === 'place' && (
            <label style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 12.5, fontWeight: 700 }}>
              <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <MapPin size={14} /> Destination ({allPlaces.length} places)
              </span>
              <select
                value={selectedSlug}
                onChange={(e) => setSelectedSlug(e.target.value)}
                style={{ padding: '9px 10px', borderRadius: 10, border: '1px solid var(--border)', background: 'var(--card)', color: 'var(--ink)' }}
              >
                {allPlaces.map((p) => (
                  <option key={p.slug} value={p.slug}>
                    {p.name}
                  </option>
                ))}
              </select>
            </label>
          )}

          {activeCategory === 'day_trip' && (
            <label style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 12.5, fontWeight: 700 }}>
              <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <Calendar size={14} /> Day Trip Date (Asia/Kolkata)
              </span>
              {dayGroups.length === 0 ? (
                <div style={{ fontSize: 12.5, color: 'var(--muted)', fontWeight: 500 }}>
                  No visits logged yet. Log a place visit in My Journey to auto-build your day trip route.
                </div>
              ) : (
                <select
                  value={selectedDayKey}
                  onChange={(e) => setSelectedDayKey(e.target.value)}
                  style={{ padding: '9px 10px', borderRadius: 10, border: '1px solid var(--border)', background: 'var(--card)', color: 'var(--ink)' }}
                >
                  {dayGroups.map((g) => (
                    <option key={g.dateKey} value={g.dateKey}>
                      {g.displayDate} ({g.totalPlaces} places)
                    </option>
                  ))}
                </select>
              )}
            </label>
          )}

          {activeCategory === 'monthly' && (
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
              <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12.5, fontWeight: 700 }}>
                <span>Month</span>
                <select
                  value={selectedMonth}
                  onChange={(e) => setSelectedMonth(Number(e.target.value))}
                  style={{ padding: '8px 10px', borderRadius: 10, border: '1px solid var(--border)', background: 'var(--card)', color: 'var(--ink)' }}
                >
                  {Array.from({ length: 12 }, (_, idx) => idx + 1).map((m) => (
                    <option key={m} value={m}>
                      {new Date(2026, m - 1, 1).toLocaleString('en-IN', { month: 'long' })}
                    </option>
                  ))}
                </select>
              </label>
              <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12.5, fontWeight: 700 }}>
                <span>Year</span>
                <input
                  type="number"
                  min={2020}
                  max={2035}
                  value={selectedYear}
                  onChange={(e) => setSelectedYear(Number(e.target.value) || currentYear)}
                  style={{ padding: '8px 10px', borderRadius: 10, border: '1px solid var(--border)', background: 'var(--card)', color: 'var(--ink)' }}
                />
              </label>
            </div>
          )}

          {activeCategory === 'yearly' && (
            <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12.5, fontWeight: 700 }}>
              <span>Year (12-Month Grid)</span>
              <input
                type="number"
                min={2020}
                max={2035}
                value={selectedYear}
                onChange={(e) => setSelectedYear(Number(e.target.value) || currentYear)}
                style={{ padding: '8px 10px', borderRadius: 10, border: '1px solid var(--border)', background: 'var(--card)', color: 'var(--ink)' }}
              />
            </label>
          )}

          {/* Replace Photo & Zoom */}
          <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={handlePhotoUpload}
              style={{ display: 'none' }}
            />
            <button
              type="button"
              className="btn outline"
              onClick={() => fileInputRef.current?.click()}
              style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12.5 }}
            >
              <ImagePlus size={14} /> Replace Photo
            </button>

            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12, fontWeight: 600 }}>
              <ZoomIn size={14} />
              <span>Zoom</span>
              <input
                type="range"
                min={1}
                max={3}
                step={0.05}
                value={settings.photoCrop.zoom}
                onChange={(e) =>
                  setSettings((prev) => ({
                    ...prev,
                    photoCrop: { ...prev.photoCrop, zoom: Number(e.target.value) },
                  }))
                }
              />
            </label>
          </div>

          {/* Display-Only Title, Date & Studio Caption */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12, fontWeight: 700 }}>
              <span>Display Title (optional)</span>
              <input
                type="text"
                maxLength={80}
                placeholder="Custom headline…"
                value={settings.customTitle || ''}
                onChange={(e) => applyStudioChange((prev) => ({ ...prev, customTitle: e.target.value }))}
                style={{ padding: '8px 10px', borderRadius: 10, border: '1px solid var(--border)', background: 'var(--card)', color: 'var(--ink)' }}
              />
            </label>
            <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12, fontWeight: 700 }}>
              <span>Display Date Text (optional)</span>
              <input
                type="text"
                maxLength={40}
                placeholder="e.g. Winter 2026"
                value={settings.customDateText || ''}
                onChange={(e) => applyStudioChange((prev) => ({ ...prev, customDateText: e.target.value }))}
                style={{ padding: '8px 10px', borderRadius: 10, border: '1px solid var(--border)', background: 'var(--card)', color: 'var(--ink)' }}
              />
            </label>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr auto', gap: 10, alignItems: 'end' }}>
            <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12, fontWeight: 700 }}>
              <span>Personal Caption (optional)</span>
              <input
                type="text"
                maxLength={240}
                placeholder="Write a personal note for this memory…"
                value={settings.customCaption || ''}
                onChange={(e) => applyStudioChange((prev) => ({ ...prev, customCaption: e.target.value }))}
                style={{ padding: '8px 10px', borderRadius: 10, border: '1px solid var(--border)', background: 'var(--card)', color: 'var(--ink)' }}
              />
            </label>
            <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12, fontWeight: 700 }}>
              <span>Text Position</span>
              <select
                value={settings.textPosition || 'bottom'}
                onChange={(e) =>
                  applyStudioChange((prev) => ({
                    ...prev,
                    textPosition: e.target.value as MemoryRenderSettings['textPosition'],
                  }))
                }
                style={{ padding: '8px 10px', borderRadius: 10, border: '1px solid var(--border)', background: 'var(--card)', color: 'var(--ink)' }}
              >
                <option value="bottom">Bottom</option>
                <option value="top">Top</option>
                <option value="overlay">Overlay</option>
              </select>
            </label>
          </div>

          {/* Fonts, Paper Tone & Frame Style */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 8 }}>
            <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12, fontWeight: 700 }}>
              <span style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                <Layers size={13} /> Font
              </span>
              <select
                value={settings.fontChoice}
                onChange={(e) =>
                  applyStudioChange((prev) => ({
                    ...prev,
                    fontChoice: e.target.value as MemoryRenderSettings['fontChoice'],
                  }))
                }
                style={{ padding: '8px 10px', borderRadius: 10, border: '1px solid var(--border)', background: 'var(--card)', color: 'var(--ink)' }}
              >
                <option value="editorial">Editorial Serif</option>
                <option value="modern">Modern Sans</option>
                <option value="heritage">Heritage Palatino</option>
                <option value="script">Classic Scrapbook</option>
              </select>
            </label>

            <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12, fontWeight: 700 }}>
              <span>Paper Tone</span>
              <select
                value={settings.paperTone}
                onChange={(e) =>
                  applyStudioChange((prev) => ({
                    ...prev,
                    paperTone: e.target.value as MemoryRenderSettings['paperTone'],
                  }))
                }
                style={{ padding: '8px 10px', borderRadius: 10, border: '1px solid var(--border)', background: 'var(--card)', color: 'var(--ink)' }}
              >
                <option value="ivory">Warm Ivory</option>
                <option value="sand">Vintage Sand</option>
                <option value="sage">Sahyadri Sage</option>
                <option value="charcoal">Night Charcoal</option>
              </select>
            </label>

            <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12, fontWeight: 700 }}>
              <span>Frame</span>
              <select
                value={settings.frameStyle || 'minimal'}
                onChange={(e) =>
                  applyStudioChange((prev) => ({
                    ...prev,
                    frameStyle: e.target.value as MemoryFrameStyle,
                  }))
                }
                style={{ padding: '8px 10px', borderRadius: 10, border: '1px solid var(--border)', background: 'var(--card)', color: 'var(--ink)' }}
              >
                {FRAME_STYLES.map((f) => (
                  <option key={f.key} value={f.key}>
                    {f.label}
                  </option>
                ))}
              </select>
            </label>
          </div>

          {/* Filter Presets & Studio Toolbar (Undo/Redo/Rotate/Adjustments) */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
              <span style={{ fontSize: 12, fontWeight: 700 }}>Filter:</span>
              {FILTER_PRESETS.map((fp) => {
                const active = (settings.filterPreset || 'none') === fp.key;
                return (
                  <button
                    key={fp.key}
                    type="button"
                    onClick={() => applyStudioChange((prev) => ({ ...prev, filterPreset: fp.key }))}
                    className={`btn ${active ? '' : 'outline'}`}
                    style={{ padding: '4px 9px', fontSize: 11.5 }}
                  >
                    {fp.label}
                  </button>
                );
              })}
            </div>

            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
              <button
                type="button"
                className="btn outline"
                onClick={handleUndo}
                disabled={undoStack.length === 0}
                style={{ padding: '5px 9px', fontSize: 11.5, display: 'inline-flex', alignItems: 'center', gap: 4 }}
              >
                <Undo2 size={13} /> Undo
              </button>
              <button
                type="button"
                className="btn outline"
                onClick={handleRedo}
                disabled={redoStack.length === 0}
                style={{ padding: '5px 9px', fontSize: 11.5, display: 'inline-flex', alignItems: 'center', gap: 4 }}
              >
                <Redo2 size={13} /> Redo
              </button>
              <button
                type="button"
                className="btn outline"
                onClick={() =>
                  applyStudioChange((prev) => ({
                    ...prev,
                    rotation: (((prev.rotation || 0) + 90) % 360) as 0 | 90 | 180 | 270,
                  }))
                }
                style={{ padding: '5px 9px', fontSize: 11.5, display: 'inline-flex', alignItems: 'center', gap: 4 }}
              >
                <RotateCw size={13} /> Rotate 90°
              </button>
              <button
                type="button"
                className={`btn ${showAdjustments ? '' : 'outline'}`}
                onClick={() => setShowAdjustments((v) => !v)}
                style={{ padding: '5px 9px', fontSize: 11.5, display: 'inline-flex', alignItems: 'center', gap: 4 }}
              >
                <Sliders size={13} /> Light & Color
              </button>
            </div>

            {showAdjustments && (
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))',
                  gap: 10,
                  padding: 10,
                  borderRadius: 10,
                  background: 'var(--surface-secondary)',
                  border: '1px solid var(--line)',
                }}
              >
                <label style={{ display: 'flex', flexDirection: 'column', gap: 2, fontSize: 11, fontWeight: 700 }}>
                  <span>Brightness ({Math.round(settings.brightness ?? 100)}%)</span>
                  <input
                    type="range"
                    min={50}
                    max={160}
                    step={5}
                    value={settings.brightness ?? 100}
                    onChange={(e) => setSettings((p) => ({ ...p, brightness: Number(e.target.value) }))}
                  />
                </label>
                <label style={{ display: 'flex', flexDirection: 'column', gap: 2, fontSize: 11, fontWeight: 700 }}>
                  <span>Contrast ({Math.round(settings.contrast ?? 100)}%)</span>
                  <input
                    type="range"
                    min={50}
                    max={160}
                    step={5}
                    value={settings.contrast ?? 100}
                    onChange={(e) => setSettings((p) => ({ ...p, contrast: Number(e.target.value) }))}
                  />
                </label>
                <label style={{ display: 'flex', flexDirection: 'column', gap: 2, fontSize: 11, fontWeight: 700 }}>
                  <span>Saturation ({Math.round(settings.saturation ?? 100)}%)</span>
                  <input
                    type="range"
                    min={0}
                    max={200}
                    step={5}
                    value={settings.saturation ?? 100}
                    onChange={(e) => setSettings((p) => ({ ...p, saturation: Number(e.target.value) }))}
                  />
                </label>
                <label style={{ display: 'flex', flexDirection: 'column', gap: 2, fontSize: 11, fontWeight: 700 }}>
                  <span>Warmth ({settings.warmth ?? 0})</span>
                  <input
                    type="range"
                    min={-50}
                    max={50}
                    step={5}
                    value={settings.warmth ?? 0}
                    onChange={(e) => setSettings((p) => ({ ...p, warmth: Number(e.target.value) }))}
                  />
                </label>
                <label style={{ display: 'flex', flexDirection: 'column', gap: 2, fontSize: 11, fontWeight: 700 }}>
                  <span>Exposure ({settings.exposure ?? 0})</span>
                  <input
                    type="range"
                    min={-50}
                    max={50}
                    step={5}
                    value={settings.exposure ?? 0}
                    onChange={(e) => setSettings((p) => ({ ...p, exposure: Number(e.target.value) }))}
                  />
                </label>
                <div style={{ display: 'flex', alignItems: 'flex-end' }}>
                  <button
                    type="button"
                    className="btn outline"
                    onClick={() =>
                      applyStudioChange((p) => ({
                        ...p,
                        brightness: 100,
                        contrast: 100,
                        saturation: 100,
                        warmth: 0,
                        exposure: 0,
                        rotation: 0,
                        filterPreset: 'none',
                      }))
                    }
                    style={{ padding: '4px 8px', fontSize: 11 }}
                  >
                    Reset Photo
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Collage Photo Order (Day Trip & Monthly, reuses existing records) */}
          {renderData.kind === 'day_trip' && renderData.payload.stops.length > 1 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 4, padding: 10, borderRadius: 10, background: 'var(--surface-secondary)', border: '1px solid var(--line)' }}>
              <span style={{ fontSize: 11.5, fontWeight: 700 }}>Reorder Day Trip Stops</span>
              {renderData.payload.stops.slice(0, 6).map((stop, idx, arr) => (
                <div key={stop.visitId} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: 12, gap: 8 }}>
                  <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {idx + 1}. {stop.name}
                  </span>
                  <div style={{ display: 'flex', gap: 4 }}>
                    <button
                      type="button"
                      className="btn outline"
                      disabled={idx === 0}
                      aria-label={`Move ${stop.name} up`}
                      onClick={() => moveCollageItem(arr.map((s) => s.visitId), idx, -1)}
                      style={{ padding: '2px 6px' }}
                    >
                      <ArrowUp size={12} />
                    </button>
                    <button
                      type="button"
                      className="btn outline"
                      disabled={idx === arr.length - 1}
                      aria-label={`Move ${stop.name} down`}
                      onClick={() => moveCollageItem(arr.map((s) => s.visitId), idx, 1)}
                      style={{ padding: '2px 6px' }}
                    >
                      <ArrowDown size={12} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {renderData.kind === 'monthly' && renderData.payload.highlightPhotos.length > 1 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 4, padding: 10, borderRadius: 10, background: 'var(--surface-secondary)', border: '1px solid var(--line)' }}>
              <span style={{ fontSize: 11.5, fontWeight: 700 }}>Reorder Monthly Highlight Photos</span>
              {renderData.payload.highlightPhotos.slice(0, 6).map((hp, idx, arr) => (
                <div key={hp.slug} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: 12, gap: 8 }}>
                  <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {idx + 1}. {hp.placeName}
                  </span>
                  <div style={{ display: 'flex', gap: 4 }}>
                    <button
                      type="button"
                      className="btn outline"
                      disabled={idx === 0}
                      aria-label={`Move ${hp.placeName} up`}
                      onClick={() => moveCollageItem(arr.map((p) => p.slug), idx, -1)}
                      style={{ padding: '2px 6px' }}
                    >
                      <ArrowUp size={12} />
                    </button>
                    <button
                      type="button"
                      className="btn outline"
                      disabled={idx === arr.length - 1}
                      aria-label={`Move ${hp.placeName} down`}
                      onClick={() => moveCollageItem(arr.map((p) => p.slug), idx, 1)}
                      style={{ padding: '2px 6px' }}
                    >
                      <ArrowDown size={12} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Curated Accent Colors */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <span style={{ fontSize: 12, fontWeight: 700 }}>Accent:</span>
            {CURATED_ACCENTS.map((a) => (
              <button
                key={a.color}
                type="button"
                aria-label={`Accent ${a.label}`}
                onClick={() => setSettings((prev) => ({ ...prev, accentColor: a.color }))}
                style={{
                  width: 24,
                  height: 24,
                  borderRadius: '50%',
                  background: a.color,
                  border:
                    settings.accentColor === a.color
                      ? '2.5px solid var(--ink)'
                      : '1.5px solid var(--border)',
                  cursor: 'pointer',
                }}
              />
            ))}
          </div>

          {/* Action Buttons */}
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', paddingTop: 6 }}>
            <button
              type="button"
              className="btn"
              onClick={handleSaveMemory}
              style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12.5 }}
            >
              <Save size={14} /> Save
            </button>

            <button
              type="button"
              className="btn outline"
              onClick={() =>
                setSettings((prev) => ({ ...prev, collageSeed: (prev.collageSeed || 0) + 1 }))
              }
              style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12.5 }}
            >
              <RefreshCw size={14} /> Regenerate
            </button>

            <button
              type="button"
              className="btn outline"
              onClick={() => handleDownload('png')}
              style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12.5 }}
            >
              <Download size={14} /> PNG
            </button>

            <button
              type="button"
              className="btn outline"
              onClick={() => handleDownload('jpg')}
              style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12.5 }}
            >
              <Download size={14} /> JPG
            </button>

            <button
              type="button"
              className="btn outline"
              onClick={handleDeleteMemory}
              style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12.5, color: '#dc2626', borderColor: '#fecaca' }}
            >
              <Trash2 size={14} /> Delete
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
