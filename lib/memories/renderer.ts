import type { DayTripGroup, MonthlyMemoryGroup, YearlyMemoryGroup } from './grouping';
import {
  MEMORY_SIZES,
  type MemoryCategory,
  type MemoryRenderSettings,
  type MemorySizeKey,
  type MotifType,
  type PhotoCrop,
  type PlaceTheme,
} from './types';

export interface PlaceRenderData {
  placeName: string;
  locationText: string;
  visitDateText: string;
  photoUrl: string | null;
  photoCredit?: string;
  theme: PlaceTheme;
}

export type MemoryRenderData =
  | { kind: 'place'; payload: PlaceRenderData }
  | { kind: 'day_trip'; payload: DayTripGroup & { theme: PlaceTheme } }
  | { kind: 'monthly'; payload: MonthlyMemoryGroup & { theme: PlaceTheme } }
  | { kind: 'yearly'; payload: YearlyMemoryGroup & { theme: PlaceTheme } };

const PAPER_TONES: Record<MemoryRenderSettings['paperTone'], { bg: string; ink: string; muted: string; card: string }> = {
  ivory: { bg: '#FBF8F3', ink: '#1C1917', muted: '#57534E', card: '#FFFFFF' },
  sand: { bg: '#F4EDE1', ink: '#292018', muted: '#6B5B4B', card: '#FFFDF9' },
  charcoal: { bg: '#111827', ink: '#F8FAFC', muted: '#94A3B8', card: '#1E293B' },
  sage: { bg: '#EEF4F0', ink: '#0F241B', muted: '#476355', card: '#FFFFFF' },
};

const FONT_STACKS: Record<MemoryRenderSettings['fontChoice'], { display: string; body: string }> = {
  editorial: { display: 'Georgia, "Times New Roman", serif', body: '"Segoe UI", system-ui, sans-serif' },
  modern: { display: '"Segoe UI", system-ui, sans-serif', body: '"Segoe UI", system-ui, sans-serif' },
  heritage: { display: '"Palatino Linotype", Georgia, serif', body: '"Segoe UI", system-ui, sans-serif' },
  script: { display: 'Georgia, serif', body: '"Trebuchet MS", system-ui, sans-serif' },
};

/**
 * Loads an image cleanly for Canvas 2D export (CORS-safe for remote URLs; direct for local/data URLs).
 */
export async function loadCanvasImage(url: string | null): Promise<HTMLImageElement | null> {
  if (!url || typeof window === 'undefined' || typeof Image === 'undefined') return null;
  return new Promise((resolve) => {
    const img = new Image();
    if (/^https?:\/\//i.test(url) && !url.startsWith(window.location.origin)) {
      img.crossOrigin = 'anonymous';
    }
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = url;
  });
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

function drawDesignedPlaceholder(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  accent: string,
  label: string
) {
  ctx.save();
  const grad = ctx.createLinearGradient(x, y, x + w, y + h);
  grad.addColorStop(0, `${accent}26`);
  grad.addColorStop(1, `${accent}0D`);
  ctx.fillStyle = grad;
  ctx.fillRect(x, y, w, h);

  ctx.strokeStyle = `${accent}55`;
  ctx.lineWidth = 3;
  ctx.strokeRect(x + 14, y + 14, w - 28, h - 28);

  ctx.fillStyle = accent;
  ctx.font = '700 26px "Segoe UI", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(label.slice(0, 32), x + w / 2, y + h / 2);
  ctx.restore();
}

function buildFilterString(settings?: MemoryRenderSettings): string {
  if (!settings) return 'none';
  let bright = (settings.brightness ?? 100) + (settings.exposure ?? 0) * 0.6;
  let contr = settings.contrast ?? 100;
  let sat = settings.saturation ?? 100;
  let sepia = Math.max(0, settings.warmth ?? 0) * 0.7;
  const hue = (settings.warmth ?? 0) < 0 ? (settings.warmth ?? 0) * 0.35 : 0;

  switch (settings.filterPreset) {
    case 'sahyadri':
      contr += 8;
      sat += 18;
      break;
    case 'vintage':
      sepia += 32;
      contr -= 6;
      bright += 4;
      break;
    case 'golden':
      sepia += 22;
      sat += 15;
      bright += 6;
      break;
    case 'monochrome':
      sat = 0;
      contr += 14;
      break;
    case 'vivid':
      sat += 32;
      contr += 12;
      break;
  }

  return `brightness(${Math.max(40, Math.min(180, bright))}%) contrast(${Math.max(50, Math.min(180, contr))}%) saturate(${Math.max(0, Math.min(240, sat))}%) sepia(${Math.max(0, Math.min(100, sepia))}%) hue-rotate(${hue}deg)`;
}

function drawPhotoWithCrop(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement | null,
  x: number,
  y: number,
  w: number,
  h: number,
  crop: PhotoCrop,
  accent: string,
  fallbackLabel: string,
  settings?: MemoryRenderSettings
) {
  ctx.save();
  drawRoundedRect(ctx, x, y, w, h, 18);
  ctx.clip();

  if (!img || !(img.naturalWidth || img.width)) {
    drawDesignedPlaceholder(ctx, x, y, w, h, accent, fallbackLabel);
    ctx.restore();
    return;
  }

  const rot = settings?.rotation ?? 0;
  const rad = (rot * Math.PI) / 180;
  const rotated90 = rot === 90 || rot === 270;
  const iw = img.naturalWidth || img.width;
  const ih = img.naturalHeight || img.height;
  const effW = rotated90 ? ih : iw;
  const effH = rotated90 ? iw : ih;

  const baseScale = Math.max(w / effW, h / effH);
  const zoom = Math.max(1, Math.min(3, crop?.zoom || 1));
  const drawW = iw * baseScale * zoom;
  const drawH = ih * baseScale * zoom;

  const maxOffsetX = Math.max(0, (effW * baseScale * zoom - w) / 2);
  const maxOffsetY = Math.max(0, (effH * baseScale * zoom - h) / 2);
  const panX = Math.max(-1, Math.min(1, crop?.x || 0)) * maxOffsetX;
  const panY = Math.max(-1, Math.min(1, crop?.y || 0)) * maxOffsetY;

  if ('filter' in ctx) {
    (ctx as any).filter = buildFilterString(settings);
  }

  ctx.translate(x + w / 2 + panX, y + h / 2 + panY);
  if (rad) ctx.rotate(rad);
  ctx.drawImage(img, -drawW / 2, -drawH / 2, drawW, drawH);
  ctx.restore();
}

function drawMotif(
  ctx: CanvasRenderingContext2D,
  motif: MotifType,
  x: number,
  y: number,
  size: number,
  color: string
) {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = Math.max(2, size * 0.05);
  ctx.globalAlpha = 0.24;

  if (motif === 'fort-wall') {
    const bw = size / 5;
    ctx.beginPath();
    ctx.moveTo(x, y + size * 0.8);
    ctx.lineTo(x, y + size * 0.3);
    for (let i = 0; i < 5; i++) {
      const topY = i % 2 === 0 ? y + size * 0.15 : y + size * 0.35;
      ctx.lineTo(x + i * bw, topY);
      ctx.lineTo(x + (i + 1) * bw, topY);
    }
    ctx.lineTo(x + size, y + size * 0.8);
    ctx.stroke();
  } else if (motif === 'temple-spire') {
    ctx.beginPath();
    ctx.moveTo(x + size * 0.5, y + size * 0.08);
    ctx.lineTo(x + size * 0.85, y + size * 0.82);
    ctx.lineTo(x + size * 0.15, y + size * 0.82);
    ctx.closePath();
    ctx.stroke();
  } else if (motif === 'waves') {
    for (let row = 0; row < 3; row++) {
      const wy = y + size * (0.3 + row * 0.22);
      ctx.beginPath();
      ctx.moveTo(x, wy);
      ctx.quadraticCurveTo(x + size * 0.25, wy - 10, x + size * 0.5, wy);
      ctx.quadraticCurveTo(x + size * 0.75, wy + 10, x + size, wy);
      ctx.stroke();
    }
  } else if (motif === 'arches') {
    ctx.beginPath();
    ctx.moveTo(x + size * 0.15, y + size * 0.85);
    ctx.lineTo(x + size * 0.15, y + size * 0.45);
    ctx.arc(x + size * 0.5, y + size * 0.45, size * 0.35, Math.PI, 0);
    ctx.lineTo(x + size * 0.85, y + size * 0.85);
    ctx.stroke();
  } else if (motif === 'mountain-ridge') {
    ctx.beginPath();
    ctx.moveTo(x, y + size * 0.82);
    ctx.lineTo(x + size * 0.35, y + size * 0.24);
    ctx.lineTo(x + size * 0.62, y + size * 0.54);
    ctx.lineTo(x + size * 0.8, y + size * 0.32);
    ctx.lineTo(x + size, y + size * 0.82);
    ctx.stroke();
  } else {
    ctx.beginPath();
    ctx.arc(x + size * 0.5, y + size * 0.5, size * 0.36, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();
}

function wrapTextLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number
): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let current = '';

  for (const w of words) {
    const candidate = current ? `${current} ${w}` : w;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      current = w;
      if (lines.length >= maxLines) break;
    }
  }
  if (current && lines.length < maxLines) {
    lines.push(current);
  }
  if (lines.length === maxLines && words.join(' ').length > lines.join(' ').length) {
    const last = lines[maxLines - 1];
    lines[maxLines - 1] = last.length > 3 ? `${last.slice(0, -2).trim()}…` : `${last}…`;
  }
  return lines;
}

function drawExplorePuneMark(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  inkColor: string,
  accentColor: string
) {
  ctx.save();
  ctx.fillStyle = accentColor;
  ctx.beginPath();
  ctx.arc(x + 12, y - 7, 6, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = inkColor;
  ctx.globalAlpha = 0.72;
  ctx.font = '700 20px "Segoe UI", system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('EXPLORE PUNE · TRAVEL MEMORIES', x + 28, y);
  ctx.restore();
}

/**
 * Single Canvas 2D renderer used for both live preview and PNG/JPG export.
 * Each size (1080x1350, 1080x1080, 1920x1080) uses dedicated layout proportions.
 */
export async function render(
  ctx: CanvasRenderingContext2D,
  template: MemoryCategory,
  data: MemoryRenderData,
  settings: MemoryRenderSettings,
  size: MemorySizeKey
): Promise<void> {
  if (typeof document !== 'undefined' && document.fonts?.ready) {
    try {
      await document.fonts.ready;
    } catch {
      // Proceed cleanly
    }
  }

  const dims = MEMORY_SIZES[size];
  const W = dims.width;
  const H = dims.height;
  const tone = PAPER_TONES[settings.paperTone] || PAPER_TONES.ivory;
  const fonts = FONT_STACKS[settings.fontChoice] || FONT_STACKS.editorial;
  const theme = data.payload.theme;
  const accent = settings.accentColor || theme.palette.accent;

  // 1. Scrapbook Paper Background + Subtle Grain Border
  ctx.save();
  ctx.fillStyle = tone.bg;
  ctx.fillRect(0, 0, W, H);

  // Outer frame based on frameStyle
  if (settings.frameStyle !== 'none') {
    ctx.strokeStyle = settings.frameStyle === 'stamp' ? accent : `${accent}44`;
    ctx.lineWidth = settings.frameStyle === 'editorial' ? 8 : 4;
    if (settings.frameStyle === 'stamp' && typeof ctx.setLineDash === 'function') {
      ctx.setLineDash([16, 10]);
    }
    ctx.strokeRect(28, 28, W - 56, H - 56);
    if (typeof ctx.setLineDash === 'function') {
      ctx.setLineDash([]);
    }
  }
  ctx.restore();

  // Destination Motif Watermark
  drawMotif(ctx, theme.motif, W - 180, 56, 110, accent);

  if (template === 'place' && data.kind === 'place') {
    const p = data.payload;
    const img = await loadCanvasImage(p.photoUrl);
    const title = (settings.customTitle || p.placeName).trim();
    const dateText = (settings.customDateText || p.visitDateText).trim();
    const captionText = (settings.customCaption || p.theme.caption).trim();

    if (size === 'landscape') {
      // 1920x1080 Split Scrapbook Layout
      const photoX = 88;
      const photoY = 96;
      const photoW = 980;
      const photoH = 888;
      ctx.save();
      ctx.translate(photoX + photoW / 2, photoY + photoH / 2);
      ctx.rotate(-0.015);
      ctx.fillStyle = tone.card;
      ctx.shadowColor = 'rgba(0,0,0,0.16)';
      ctx.shadowBlur = 28;
      ctx.fillRect(-photoW / 2 - 20, -photoH / 2 - 20, photoW + 40, photoH + 56);
      ctx.restore();

      drawPhotoWithCrop(ctx, img, photoX, photoY, photoW, photoH, settings.photoCrop, accent, title, settings);

      const textX = 1140;
      const textW = W - textX - 88;
      ctx.fillStyle = accent;
      ctx.font = `700 24px ${fonts.body}`;
      ctx.fillText(p.theme.category.toUpperCase(), textX, 180);

      ctx.fillStyle = tone.ink;
      ctx.font = `800 66px ${fonts.display}`;
      const titleLines = wrapTextLines(ctx, title, textW, 3);
      titleLines.forEach((line, i) => ctx.fillText(line, textX, 270 + i * 76));

      const afterTitleY = 270 + titleLines.length * 76 + 34;
      ctx.fillStyle = tone.muted;
      ctx.font = `600 28px ${fonts.body}`;
      wrapTextLines(ctx, `📍 ${p.locationText}`, textW, 2).forEach((l, i) =>
        ctx.fillText(l, textX, afterTitleY + i * 38)
      );

      ctx.fillStyle = accent;
      ctx.font = `700 28px ${fonts.body}`;
      ctx.fillText(`🗓️ ${dateText}`, textX, afterTitleY + 220);

      ctx.fillStyle = tone.muted;
      ctx.font = `italic 26px ${fonts.body}`;
      wrapTextLines(ctx, captionText, textW, 3).forEach((l, i) =>
        ctx.fillText(l, textX, afterTitleY + 178 + i * 36)
      );

      drawExplorePuneMark(ctx, textX, H - 82, tone.ink, accent);
    } else {
      // Portrait (4:5), Story (9:16), Square (1:1), Poster (1600x2400)
      const pad = size === 'poster' ? 96 : 74;
      const photoW = W - pad * 2;
      const photoH =
        size === 'story'
          ? 1140
          : size === 'poster'
            ? 1420
            : size === 'portrait'
              ? 760
              : 540;
      const photoY = settings.textPosition === 'top' ? H - photoH - 120 : 92;

      ctx.save();
      ctx.translate(W / 2, photoY + photoH / 2);
      ctx.rotate(-0.012);
      ctx.fillStyle = tone.card;
      ctx.shadowColor = 'rgba(0,0,0,0.14)';
      ctx.shadowBlur = 24;
      ctx.fillRect(-photoW / 2 - 18, -photoH / 2 - 18, photoW + 36, photoH + 54);
      ctx.restore();

      drawPhotoWithCrop(ctx, img, pad, photoY, photoW, photoH, settings.photoCrop, accent, title, settings);

      const textPos = settings.textPosition || 'bottom';
      const metaY = textPos === 'top' ? 92 : textPos === 'overlay' ? photoY + photoH - 180 : photoY + photoH + 68;
      if (textPos === 'overlay') {
        ctx.save();
        const g = ctx.createLinearGradient(0, photoY + photoH - 280, 0, photoY + photoH);
        g.addColorStop(0, 'rgba(0,0,0,0)');
        g.addColorStop(1, 'rgba(0,0,0,0.82)');
        ctx.fillStyle = g;
        drawRoundedRect(ctx, pad, photoY, photoW, photoH, 18);
        ctx.fill();
        ctx.restore();
      }

      ctx.fillStyle = textPos === 'overlay' ? '#FDE68A' : accent;
      ctx.font = `700 22px ${fonts.body}`;
      ctx.fillText(`${p.theme.category.toUpperCase()}  •  ${dateText}`, pad + (textPos === 'overlay' ? 28 : 0), metaY);

      ctx.fillStyle = textPos === 'overlay' ? '#FFFFFF' : tone.ink;
      ctx.font = `800 ${size === 'poster' ? 68 : size === 'portrait' || size === 'story' ? 56 : 48}px ${fonts.display}`;
      const titleLines = wrapTextLines(ctx, title, photoW - (textPos === 'overlay' ? 56 : 0), 2);
      titleLines.forEach((l, i) => ctx.fillText(l, pad + (textPos === 'overlay' ? 28 : 0), metaY + 62 + i * 62));

      const afterY = metaY + 62 + titleLines.length * 62 + 14;
      ctx.fillStyle = textPos === 'overlay' ? '#E2E8F0' : tone.muted;
      ctx.font = `600 24px ${fonts.body}`;
      wrapTextLines(ctx, `📍 ${p.locationText}`, photoW - (textPos === 'overlay' ? 56 : 0), 1).forEach((l) =>
        ctx.fillText(l, pad + (textPos === 'overlay' ? 28 : 0), afterY)
      );

      if (size === 'portrait' || size === 'story' || size === 'poster') {
        ctx.font = `italic 24px ${fonts.body}`;
        wrapTextLines(ctx, captionText, photoW - (textPos === 'overlay' ? 56 : 0), 2).forEach((l, i) =>
          ctx.fillText(l, pad + (textPos === 'overlay' ? 28 : 0), afterY + 48 + i * 34)
        );
      }

      drawExplorePuneMark(ctx, pad, H - 64, tone.ink, accent);
    }
  } else if (template === 'day_trip' && data.kind === 'day_trip') {
    const d = data.payload;
    const pad = 74;
    const title = (settings.customTitle || `Day Trip · ${d.displayDate}`).trim();
    const dateText = (settings.customDateText || `${d.totalPlaces} Places Visited`).trim();

    ctx.fillStyle = accent;
    ctx.font = `700 22px ${fonts.body}`;
    ctx.fillText(`DAY TRIP JOURNAL  •  ${dateText.toUpperCase()}`, pad, 100);

    ctx.fillStyle = tone.ink;
    ctx.font = `800 ${size === 'landscape' ? 56 : 46}px ${fonts.display}`;
    wrapTextLines(ctx, title, W - pad * 2, 1).forEach((l) => ctx.fillText(l, pad, 162));

    const maxVisible = size === 'landscape' ? 4 : size === 'portrait' || size === 'story' || size === 'poster' ? 4 : 3;
    const shown = d.stops.slice(0, maxVisible);
    const overflowCount = Math.max(0, d.stops.length - shown.length);

    if (size === 'landscape') {
      // Left: numbered route list, Right: 2x2 photo collage
      const listW = 760;
      shown.forEach((stop, i) => {
        const ry = 238 + i * 158;
        ctx.fillStyle = tone.card;
        drawRoundedRect(ctx, pad, ry, listW, 134, 16);
        ctx.fill();

        ctx.fillStyle = accent;
        ctx.beginPath();
        ctx.arc(pad + 44, ry + 67, 24, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.font = `800 24px ${fonts.body}`;
        ctx.textAlign = 'center';
        ctx.fillText(String(i + 1), pad + 44, ry + 75);
        ctx.textAlign = 'left';

        ctx.fillStyle = tone.ink;
        ctx.font = `700 28px ${fonts.display}`;
        wrapTextLines(ctx, stop.name, listW - 220, 1).forEach((l) =>
          ctx.fillText(l, pad + 88, ry + 58)
        );
        ctx.fillStyle = tone.muted;
        ctx.font = `500 22px ${fonts.body}`;
        ctx.fillText(stop.visitTimeLabel || stop.category, pad + 88, ry + 96);
      });
      if (overflowCount > 0) {
        ctx.fillStyle = accent;
        ctx.font = `700 26px ${fonts.body}`;
        ctx.fillText(`+${overflowCount} more places visited`, pad, 900);
      }

      const gridX = 880;
      const cellW = 460;
      const cellH = 340;
      for (let i = 0; i < shown.length; i++) {
        const col = i % 2;
        const row = Math.floor(i / 2);
        const img = await loadCanvasImage(shown[i].photoUrl);
        drawPhotoWithCrop(
          ctx,
          img,
          gridX + col * (cellW + 24),
          220 + row * (cellH + 24),
          cellW,
          cellH,
          { x: 0, y: 0, zoom: 1 },
          accent,
          shown[i].name,
          settings
        );
      }
    } else {
      // Portrait, Story, Poster & Square: top 2-photo strip + numbered route below
      const photoRowH =
        size === 'portrait' ? 380 : size === 'story' ? 520 : size === 'poster' ? 680 : 280;
      const halfW = (W - pad * 2 - 20) / 2;
      for (let i = 0; i < Math.min(2, shown.length); i++) {
        const img = await loadCanvasImage(shown[i].photoUrl);
        drawPhotoWithCrop(
          ctx,
          img,
          pad + i * (halfW + 20),
          204,
          halfW,
          photoRowH,
          { x: 0, y: 0, zoom: 1 },
          accent,
          shown[i].name,
          settings
        );
      }

      const startY = 204 + photoRowH + 36;
      const rowH =
        size === 'portrait' ? 124 : size === 'story' ? 175 : size === 'poster' ? 210 : 96;
      shown.forEach((stop, i) => {
        const ry = startY + i * rowH;
        ctx.fillStyle = tone.card;
        drawRoundedRect(ctx, pad, ry, W - pad * 2, rowH - 14, 14);
        ctx.fill();

        ctx.fillStyle = accent;
        ctx.font = `800 24px ${fonts.body}`;
        ctx.fillText(`#${i + 1}`, pad + 20, ry + (rowH - 14) / 2 + 8);

        ctx.fillStyle = tone.ink;
        ctx.font = `700 25px ${fonts.display}`;
        wrapTextLines(ctx, stop.name, W - pad * 2 - 110, 1).forEach((l) =>
          ctx.fillText(l, pad + 72, ry + (rowH - 14) / 2 + 8)
        );
      });
      if (overflowCount > 0) {
        ctx.fillStyle = accent;
        ctx.font = `700 24px ${fonts.body}`;
        ctx.fillText(`+${overflowCount} more places`, pad, startY + shown.length * rowH + 26);
      }
    }

    drawExplorePuneMark(ctx, pad, H - 60, tone.ink, accent);
  } else if (template === 'monthly' && data.kind === 'monthly') {
    const m = data.payload;
    const pad = 74;
    const title = (settings.customTitle || `${m.monthName} ${m.year}`).trim();
    const sub = (settings.customDateText || `${m.uniquePlaces} Pune Places · ${m.totalVisits} Visits`).trim();

    ctx.fillStyle = accent;
    ctx.font = `700 22px ${fonts.body}`;
    ctx.fillText(`MONTHLY SCRAPBOOK  •  ${sub.toUpperCase()}`, pad, 100);

    ctx.fillStyle = tone.ink;
    ctx.font = `800 ${size === 'landscape' ? 60 : 50}px ${fonts.display}`;
    wrapTextLines(ctx, title, W - pad * 2, 1).forEach((l) => ctx.fillText(l, pad, 166));

    const photos = m.highlightPhotos.slice(0, size === 'landscape' ? 4 : 3);
    const seed = settings.collageSeed || 0;
    const cols = photos.length <= 1 ? 1 : photos.length === 2 ? 2 : size === 'landscape' ? 4 : 2;
    const boxW = (W - pad * 2 - (cols - 1) * 24) / cols;
    const boxH =
      size === 'portrait' ? 350 : size === 'story' ? 480 : size === 'poster' ? 620 : size === 'square' ? 270 : 440;

    for (let i = 0; i < photos.length; i++) {
      const col = i % cols;
      const row = Math.floor(i / cols);
      const px = pad + col * (boxW + 24);
      const py = 210 + row * (boxH + 24);
      const img = await loadCanvasImage(photos[i].url);
      ctx.save();
      const tilt = ((i + seed) % 2 === 0 ? -1 : 1) * 0.018;
      ctx.translate(px + boxW / 2, py + boxH / 2);
      ctx.rotate(tilt);
      ctx.fillStyle = tone.card;
      ctx.fillRect(-boxW / 2 - 10, -boxH / 2 - 10, boxW + 20, boxH + 20);
      ctx.restore();
      drawPhotoWithCrop(ctx, img, px, py, boxW, boxH, { x: 0, y: 0, zoom: 1 }, accent, photos[i].placeName, settings);
    }

    const listY = size === 'landscape' ? 720 : 210 + Math.ceil(Math.max(1, photos.length) / cols) * (boxH + 24) + 34;
    const shownNames = m.placeNames.slice(0, 6);
    const more = Math.max(0, m.placeNames.length - shownNames.length);
    const summaryLine = shownNames.length
      ? `${shownNames.join('  •  ')}${more > 0 ? `  +${more} more` : ''}`
      : 'No visits logged for this month yet.';

    ctx.fillStyle = tone.muted;
    ctx.font = `600 24px ${fonts.body}`;
    wrapTextLines(ctx, summaryLine, W - pad * 2, 3).forEach((l, i) =>
      ctx.fillText(l, pad, listY + i * 36)
    );

    drawExplorePuneMark(ctx, pad, H - 60, tone.ink, accent);
  } else if (template === 'yearly' && data.kind === 'yearly') {
    const y = data.payload;
    const pad = 64;
    const title = (settings.customTitle || `Pune in ${y.year}`).trim();
    const sub = (settings.customDateText || `${y.uniquePlaces} Places · ${y.totalVisits} Total Visits`).trim();

    ctx.fillStyle = accent;
    ctx.font = `700 22px ${fonts.body}`;
    ctx.fillText(`YEAR IN REVIEW  •  ${sub.toUpperCase()}`, pad, 92);

    ctx.fillStyle = tone.ink;
    ctx.font = `800 ${size === 'landscape' ? 54 : 46}px ${fonts.display}`;
    wrapTextLines(ctx, title, W - pad * 2, 1).forEach((l) => ctx.fillText(l, pad, 152));

    // All 12 months grid: 4x3 on landscape/square, 3x4 on portrait/story/poster
    const cols = size === 'portrait' || size === 'story' || size === 'poster' ? 3 : 4;
    const rows = size === 'portrait' || size === 'story' || size === 'poster' ? 4 : 3;
    const gap = 18;
    const gridTop = 188;
    const gridBottom = H - 220;
    const cellW = (W - pad * 2 - gap * (cols - 1)) / cols;
    const cellH = (gridBottom - gridTop - gap * (rows - 1)) / rows;

    for (let i = 0; i < y.months.length; i++) {
      const tile = y.months[i];
      const col = i % cols;
      const row = Math.floor(i / cols);
      const tx = pad + col * (cellW + gap);
      const ty = gridTop + row * (cellH + gap);

      ctx.fillStyle = tone.card;
      drawRoundedRect(ctx, tx, ty, cellW, cellH, 14);
      ctx.fill();
      ctx.strokeStyle = `${accent}33`;
      ctx.lineWidth = 2;
      ctx.stroke();

      if (tile.isEmpty) {
        ctx.fillStyle = accent;
        ctx.font = `800 20px ${fonts.body}`;
        ctx.fillText(tile.shortName.toUpperCase(), tx + 16, ty + 34);

        ctx.fillStyle = tone.muted;
        ctx.font = `500 18px ${fonts.body}`;
        ctx.fillText('No trips yet', tx + 16, ty + cellH / 2 + 8);
      } else {
        const img = await loadCanvasImage(tile.representativePhotoUrl);
        drawPhotoWithCrop(
          ctx,
          img,
          tx + 10,
          ty + 40,
          cellW - 20,
          cellH - 82,
          { x: 0, y: 0, zoom: 1 },
          accent,
          tile.representativePlaceName || tile.shortName,
          settings
        );
        ctx.fillStyle = accent;
        ctx.font = `800 19px ${fonts.body}`;
        ctx.fillText(`${tile.shortName.toUpperCase()} · ${tile.visitCount}`, tx + 14, ty + 28);

        if (tile.representativePlaceName) {
          ctx.fillStyle = tone.ink;
          ctx.font = `600 16px ${fonts.body}`;
          wrapTextLines(ctx, tile.representativePlaceName, cellW - 28, 1).forEach((l) =>
            ctx.fillText(l, tx + 14, ty + cellH - 14)
          );
        }
      }
    }

    drawExplorePuneMark(ctx, pad, H - 56, tone.ink, accent);
  }
}

export function exportCanvasToBlob(
  canvas: HTMLCanvasElement,
  format: 'png' | 'jpg',
  quality = 0.92
): Promise<Blob> {
  return new Promise((resolve, reject) => {
    const mime = format === 'jpg' ? 'image/jpeg' : 'image/png';
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(blob);
        else reject(new Error(`Failed to export canvas as ${format.toUpperCase()}`));
      },
      mime,
      format === 'jpg' ? quality : undefined
    );
  });
}
