import fs from 'fs/promises';
import path from 'path';
import sharp, { type OverlayOptions } from 'sharp';
import type { RecapPeriodType } from '@/lib/journey/trackingTypes';

export interface ServerMemoryPhotoInput {
  placeName: string;
  slug?: string;
  dataUrlOrPath: string;
  isUserUploaded: boolean;
}

export interface ServerMemoryGenerateInput {
  periodType: RecapPeriodType;
  periodKey: string;
  title: string;
  subtitle: string;
  caption?: string;
  places: string[];
  statsLine: string;
  photos: ServerMemoryPhotoInput[];
}

function escapeXml(value: string): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function wrapText(text: string, maxChars: number, maxLines: number): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const lines: string[] = [];
  let current = '';
  for (const w of words) {
    const candidate = current ? `${current} ${w}` : w;
    if (candidate.length <= maxChars) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      current = w;
      if (lines.length >= maxLines) break;
    }
  }
  if (current && lines.length < maxLines) lines.push(current);
  return lines.slice(0, maxLines);
}

async function loadImageBuffer(src: string): Promise<Buffer | null> {
  if (!src) return null;
  try {
    if (src.startsWith('data:image/')) {
      const commaIdx = src.indexOf(',');
      if (commaIdx === -1) return null;
      return Buffer.from(src.slice(commaIdx + 1), 'base64');
    }
    if (src.startsWith('/')) {
      const diskPath = path.join(process.cwd(), 'public', src.replace(/^\/+/, ''));
      return await fs.readFile(diskPath);
    }
    if (src.startsWith('http://') || src.startsWith('https://')) {
      const res = await fetch(src, { signal: AbortSignal.timeout(8000) });
      if (!res.ok) return null;
      const arr = await res.arrayBuffer();
      return Buffer.from(arr);
    }
  } catch {
    return null;
  }
  return null;
}

/**
 * Generates ONE final composite 1080x1350 JPEG memory image for Daily, Monthly,
 * or Yearly recaps using Sharp. Prefers user-uploaded photos and falls back to
 * verified Explore Pune destination images when a visited place has no user photo.
 */
export async function generateRecapMemoryImage(
  input: ServerMemoryGenerateInput
): Promise<Buffer> {
  const W = 1080;
  const H = 1350;
  const pad = 64;

  const palette =
    input.periodType === 'daily'
      ? { bg: '#FFFDF7', ink: '#0F172A', accent: '#B45309', muted: '#475569', tag: 'DAILY JOURNEY MEMORY' }
      : input.periodType === 'monthly'
        ? { bg: '#F4F7F4', ink: '#0F172A', accent: '#047857', muted: '#475569', tag: 'MONTHLY PUNE RECAP' }
        : { bg: '#FAF5EE', ink: '#0F172A', accent: '#991B1B', muted: '#475569', tag: 'YEAR IN REVIEW · PUNE' };

  // Load up to 4 photos (prefer user-uploaded photos first)
  const sortedPhotos = [...input.photos].sort(
    (a, b) => Number(b.isUserUploaded) - Number(a.isUserUploaded)
  );
  const loadedEntries: Array<{ buffer: Buffer; placeName: string; isUser: boolean }> = [];
  for (const item of sortedPhotos) {
    if (loadedEntries.length >= 4) break;
    const buf = await loadImageBuffer(item.dataUrlOrPath);
    if (buf) {
      loadedEntries.push({
        buffer: buf,
        placeName: item.placeName,
        isUser: item.isUserUploaded,
      });
    }
  }

  // Compute collage layout boxes inside photo area
  const photoTop = 250;
  const photoAreaW = W - pad * 2;
  const photoAreaH = 720;
  const gap = 18;

  type Box = { left: number; top: number; width: number; height: number };
  const boxes: Box[] = [];
  const count = loadedEntries.length;
  if (count === 1) {
    boxes.push({ left: pad, top: photoTop, width: photoAreaW, height: photoAreaH });
  } else if (count === 2) {
    const halfH = Math.floor((photoAreaH - gap) / 2);
    boxes.push({ left: pad, top: photoTop, width: photoAreaW, height: halfH });
    boxes.push({ left: pad, top: photoTop + halfH + gap, width: photoAreaW, height: halfH });
  } else if (count === 3) {
    const topH = Math.floor((photoAreaH - gap) * 0.56);
    const botH = photoAreaH - gap - topH;
    const halfW = Math.floor((photoAreaW - gap) / 2);
    boxes.push({ left: pad, top: photoTop, width: photoAreaW, height: topH });
    boxes.push({ left: pad, top: photoTop + topH + gap, width: halfW, height: botH });
    boxes.push({ left: pad + halfW + gap, top: photoTop + topH + gap, width: halfW, height: botH });
  } else if (count >= 4) {
    const halfW = Math.floor((photoAreaW - gap) / 2);
    const halfH = Math.floor((photoAreaH - gap) / 2);
    boxes.push({ left: pad, top: photoTop, width: halfW, height: halfH });
    boxes.push({ left: pad + halfW + gap, top: photoTop, width: halfW, height: halfH });
    boxes.push({ left: pad, top: photoTop + halfH + gap, width: halfW, height: halfH });
    boxes.push({ left: pad + halfW + gap, top: photoTop + halfH + gap, width: halfW, height: halfH });
  }

  const composites: OverlayOptions[] = [];
  for (let i = 0; i < boxes.length; i++) {
    const b = boxes[i];
    const resized = await sharp(loadedEntries[i].buffer)
      .rotate()
      .resize(b.width, b.height, { fit: 'cover', position: 'centre' })
      .jpeg({ quality: 88 })
      .toBuffer();
    composites.push({ input: resized, left: b.left, top: b.top });
  }

  const titleLines = wrapText(input.title, 28, 2);
  const placesLine = input.places.slice(0, 6).join('  •  ') + (input.places.length > 6 ? `  +${input.places.length - 6} more` : '');
  const placesWrapped = wrapText(placesLine || input.subtitle, 54, 2);
  const captionWrapped = input.caption ? wrapText(input.caption, 58, 2) : [];

  const svg = `
    <svg width="${W}" height="${H}" xmlns="http://www.w3.org/2000/svg">
      <rect width="${W}" height="${H}" fill="${palette.bg}" />
      <rect x="28" y="28" width="${W - 56}" height="${H - 56}" fill="none" stroke="${palette.accent}" stroke-opacity="0.28" stroke-width="4" rx="18" />

      <text x="${pad}" y="96" font-family="Segoe UI, Arial, sans-serif" font-size="22" font-weight="800" letter-spacing="2" fill="${palette.accent}">
        ${escapeXml(palette.tag)}  •  ${escapeXml(input.periodKey)}
      </text>

      ${titleLines
        .map(
          (line, idx) =>
            `<text x="${pad}" y="${156 + idx * 54}" font-family="Georgia, serif" font-size="46" font-weight="800" fill="${palette.ink}">${escapeXml(line)}</text>`
        )
        .join('')}

      ${
        count === 0
          ? `<rect x="${pad}" y="${photoTop}" width="${photoAreaW}" height="${photoAreaH}" rx="18" fill="${palette.accent}" fill-opacity="0.08" stroke="${palette.accent}" stroke-opacity="0.25" stroke-width="2" />
             <text x="${W / 2}" y="${photoTop + photoAreaH / 2}" text-anchor="middle" font-family="Georgia, serif" font-size="30" font-weight="700" fill="${palette.accent}">
               ${escapeXml(input.subtitle)}
             </text>`
          : ''
      }

      <text x="${pad}" y="1028" font-family="Segoe UI, Arial, sans-serif" font-size="23" font-weight="700" fill="${palette.accent}">
        ${escapeXml(input.statsLine)}
      </text>

      ${placesWrapped
        .map(
          (line, idx) =>
            `<text x="${pad}" y="${1076 + idx * 36}" font-family="Segoe UI, Arial, sans-serif" font-size="25" font-weight="600" fill="${palette.ink}">${escapeXml(line)}</text>`
        )
        .join('')}

      ${captionWrapped
        .map(
          (line, idx) =>
            `<text x="${pad}" y="${1162 + idx * 32}" font-family="Georgia, serif" font-style="italic" font-size="22" fill="${palette.muted}">"${escapeXml(line)}"</text>`
        )
        .join('')}

      <line x1="${pad}" y1="1245" x2="${W - pad}" y2="1245" stroke="${palette.accent}" stroke-opacity="0.22" stroke-width="2" />
      <text x="${pad}" y="1288" font-family="Segoe UI, Arial, sans-serif" font-size="22" font-weight="800" fill="${palette.ink}">
        EXPLORE PUNE
      </text>
      <text x="${W - pad}" y="1288" text-anchor="end" font-family="Segoe UI, Arial, sans-serif" font-size="18" font-weight="600" fill="${palette.muted}">
        explorepune-guide.vercel.app
      </text>
    </svg>
  `;

  return sharp(Buffer.from(svg))
    .composite(composites)
    .jpeg({ quality: 88, mozjpeg: true })
    .toBuffer();
}
