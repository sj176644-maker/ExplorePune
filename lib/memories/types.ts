export type MemoryCategory = 'place' | 'day_trip' | 'monthly' | 'yearly';

export type MemorySizeKey = 'portrait' | 'story' | 'square' | 'landscape' | 'poster';

export interface MemoryDimensions {
  width: number;
  height: number;
  label: string;
}

export const MEMORY_SIZES: Record<MemorySizeKey, MemoryDimensions> = {
  portrait: { width: 1080, height: 1350, label: '4:5 IG Post (1080×1350)' },
  story: { width: 1080, height: 1920, label: '9:16 IG Story (1080×1920)' },
  square: { width: 1080, height: 1080, label: '1:1 Square (1080×1080)' },
  landscape: { width: 1920, height: 1080, label: '16:9 Wide (1920×1080)' },
  poster: { width: 1600, height: 2400, label: 'High-Res Poster (1600×2400)' },
};

export interface PhotoCrop {
  x: number; // -1 to 1 normalized pan
  y: number; // -1 to 1 normalized pan
  zoom: number; // 1.0 to 3.0
}

export interface MemoryPhotoRecord {
  id: string;
  user_id: string;
  destination_id: string; // place slug
  visit_date: string; // YYYY-MM-DD in Asia/Kolkata
  storage_path: string;
  data_url: string; // compressed, EXIF-stripped JPEG/WebP
  source_credit?: string;
  journey_id?: string | null;
  caption?: string | null;
  crop: PhotoCrop;
  created_at: string;
}

export type MemoryFilterPreset = 'none' | 'sahyadri' | 'vintage' | 'golden' | 'monochrome' | 'vivid';
export type MemoryFrameStyle = 'none' | 'minimal' | 'polaroid' | 'editorial' | 'stamp';

export interface MemoryRenderSettings {
  customTitle?: string;
  customDateText?: string;
  customCaption?: string;
  textPosition?: 'bottom' | 'top' | 'overlay';
  fontChoice: 'editorial' | 'modern' | 'heritage' | 'script';
  accentColor: string;
  paperTone: 'ivory' | 'sand' | 'charcoal' | 'sage';
  selectedPhotoIds?: string[];
  photoCrop: PhotoCrop;
  collageSeed?: number;
  brightness?: number; // 50..150
  contrast?: number; // 50..150
  saturation?: number; // 0..200
  warmth?: number; // -50..50
  exposure?: number; // -50..50
  rotation?: 0 | 90 | 180 | 270;
  filterPreset?: MemoryFilterPreset;
  frameStyle?: MemoryFrameStyle;
  layoutOverride?: LayoutVariant;
}

export interface MemoryRecord {
  id: string;
  user_id: string;
  category: MemoryCategory;
  period_key: string; // e.g. 'sinhagad-fort' | '2026-12-16' | '2026-12' | '2026'
  destination_id: string | null;
  settings: MemoryRenderSettings;
  image_path: string | null;
  updated_at: string;
}

export type LayoutVariant =
  | 'postcard-tilt'
  | 'archival-stamp'
  | 'polaroid-strip'
  | 'editorial-split'
  | 'monument-frame'
  | 'botanical-journal';

export type MotifType =
  | 'fort-wall'
  | 'temple-spire'
  | 'waves'
  | 'leaves'
  | 'arches'
  | 'compass-rose'
  | 'pillar'
  | 'mountain-ridge';

export type TypePairing =
  | 'serif-sans'
  | 'display-mono'
  | 'classic-humanist'
  | 'editorial-slab';

export interface PlaceTheme {
  slug: string;
  name: string;
  category: string;
  layoutVariant: LayoutVariant;
  palette: {
    paper: string;
    ink: string;
    accent: string;
    muted: string;
    border: string;
  };
  typePairing: TypePairing;
  motif: MotifType;
  caption: string;
}
