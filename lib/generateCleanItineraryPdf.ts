import { jsPDF } from 'jspdf';
import QRCode from 'qrcode';
import type { ItineraryPdfData, ItineraryPdfStop, PdfGenerationOptions } from './generateItineraryPdf';
import { ALL_STRUCTURED_PLACES, StructuredPlace } from './chatKnowledgeEngine';
import { LANDMARK_SPECIFIC_FOOD, getPlaceVisitorGuidelines } from './visitorGuidelines';
import { calculateDistanceKm } from './publicTransit';

export type PdfLanguage = 'en' | 'mr';
export type PdfEdition = 'travel' | 'memory';

interface EnrichedStop extends ItineraryPdfStop {
  place?: StructuredPlace;
  categoryLabel: string;
  hoursText: string;
  closureText: string;
  feeText: string;
  bestTimeText: string;
  transitText: string;
  storyText: string;
  foodItems: string[];
  visitorTips: string[];
  gpsText: string;
  guideUrl: string;
  mapsUrl: string;
  lastCheckedText: string;
  distanceFromPrevKm: number | null;
}

const PLACE_BY_SLUG = new Map(ALL_STRUCTURED_PLACES.map((p) => [p.slug, p]));

const PALETTE = {
  navy: '#0F172A',
  navyMid: '#1E293B',
  ivory: '#FAF8F4',
  card: '#FFFFFF',
  cardSoft: '#F4F1EA',
  teal: '#0F766E',
  tealLight: '#CCFBF1',
  orange: '#EA580C',
  orangeLight: '#FFEDD5',
  gold: '#D97706',
  goldLight: '#FEF3C7',
  ink: '#1E293B',
  muted: '#475569',
  subtle: '#94A3B8',
  border: '#E2DDD3',
};

const CATEGORY_LABELS: Record<string, { en: string; mr: string }> = {
  forts: { en: 'Hill Fort & Heritage', mr: 'ऐतिहासिक किल्ला' },
  heritage: { en: 'Royal Heritage', mr: 'ऐतिहासिक वारसा' },
  temples: { en: 'Sacred Shrine', mr: 'पवित्र देवस्थान' },
  museums: { en: 'Museum & Art', mr: 'संग्रहालय व कला' },
  nature: { en: 'Nature & Scenic', mr: 'निसर्गरम्य स्थळ' },
  parks: { en: 'Garden & Park', mr: 'उद्यान व बाग' },
  food: { en: 'Culinary Spot', mr: 'खाद्यसंस्कृती' },
  markets: { en: 'Local Market', mr: 'स्थानिक बाजारपेठ' },
  city_culture: { en: 'City Culture', mr: 'शहरी संस्कृती' },
};

function formatDuration(mins: number, isMr: boolean): string {
  const safe = Math.max(0, Math.round(mins || 0));
  const h = Math.floor(safe / 60);
  const m = safe % 60;
  if (isMr) {
    if (h > 0 && m > 0) return `${h} तास ${m} मि.`;
    if (h > 0) return `${h} तास`;
    return `${m} मि.`;
  }
  if (h > 0 && m > 0) return `${h}h ${m}m`;
  if (h > 0) return `${h}h`;
  return `${m}m`;
}

function formatModeLabel(mode: string, isMr: boolean): string {
  const m = (mode || '').toLowerCase();
  if (isMr) {
    if (m.includes('public') || m.includes('transit')) return 'पुणे मेट्रो व PMPML बस';
    if (m.includes('walk')) return 'पायी प्रवास';
    if (m.includes('cycl')) return 'सायकल सफर';
    return 'खाजगी वाहन / कॅब';
  }
  if (m.includes('public') || m.includes('transit')) return 'Pune Metro & PMPML';
  if (m.includes('walk')) return 'Walking';
  if (m.includes('cycl')) return 'Cycling';
  return 'Driving / Cab';
}

function enrichStops(data: ItineraryPdfData, lang: PdfLanguage): EnrichedStop[] {
  const isMr = lang === 'mr';
  let prevLat: number | undefined;
  let prevLng: number | undefined;

  return data.stops.map((s, idx) => {
    const place = s.placeSlug ? PLACE_BY_SLUG.get(s.placeSlug) : undefined;
    const catSlug = (s.category || place?.category_slug || place?.category || 'heritage').toLowerCase();
    const categoryLabel =
      CATEGORY_LABELS[catSlug]?.[isMr ? 'mr' : 'en'] ||
      (isMr ? 'पुणे आकर्षण' : 'Pune Destination');

    const displayName = isMr
      ? s.nameMr || place?.name_mr || s.name
      : s.name || place?.name || `Stop ${idx + 1}`;

    const hoursFromPlaceHours =
      Array.isArray(place?.place_hours) && place.place_hours.length > 0
        ? place.place_hours
            .map((h) =>
              h.is_closed
                ? `${h.days || 'Closed'}: Closed`
                : h.opens_at && h.closes_at
                  ? `${h.opens_at} - ${h.closes_at}`
                  : ''
            )
            .filter(Boolean)
            .join('; ')
        : '';

    const hoursRaw = isMr
      ? (place as any)?.opening_hours_mr || (place as any)?.opening_hours || hoursFromPlaceHours
      : (place as any)?.opening_hours || hoursFromPlaceHours;
    const hoursText =
      hoursRaw || (isMr ? 'माहिती उपलब्ध नाही' : 'Not available');

    const closureText = isMr
      ? (place as any)?.weekly_closure_mr || (place as any)?.weekly_closure || ''
      : (place as any)?.weekly_closure || '';

    const feeVal = s.entryCost ?? place?.entry_fee ?? null;
    const feeText =
      feeVal === 0 || place?.fee_status === 'free'
        ? isMr
          ? 'मोफत प्रवेश (सत्यापित)'
          : 'Free Entry (Verified)'
        : feeVal !== null && feeVal !== undefined
          ? `₹${feeVal} (${isMr ? 'सत्यापित' : 'Verified'})`
          : isMr
            ? 'माहिती उपलब्ध नाही'
            : 'Not available';

    const bestTimeText = isMr
      ? place?.best_time_mr || place?.best_time || 'माहिती उपलब्ध नाही'
      : place?.best_time || 'Not available';

    const transitParts: string[] = [];
    if (s.nearestMetro) transitParts.push(s.nearestMetro);
    if (s.nearestBus) transitParts.push(s.nearestBus);
    if (transitParts.length === 0 && s.transitSummary) transitParts.push(s.transitSummary);
    const transitText =
      transitParts.join(' • ') ||
      (isMr ? 'माहिती उपलब्ध नाही' : 'Not available');

    const rawDesc = isMr
      ? place?.description_mr || place?.description || ''
      : place?.description || '';
    const storyText =
      rawDesc.length > 270
        ? `${rawDesc.slice(0, 270).replace(/\s+\S*$/, '')}…`
        : rawDesc ||
          (isMr
            ? `${displayName} हे पुण्यातील एक उल्लेखनीय पर्यटन स्थळ आहे.`
            : `${displayName} is a notable destination in Pune.`);

    // Famous food near destination (from verified dataset)
    const slugFood = s.placeSlug ? LANDMARK_SPECIFIC_FOOD[s.placeSlug] : undefined;
    const guidelines = getPlaceVisitorGuidelines({
      id: s.placeId || s.placeSlug || s.name,
      slug: s.placeSlug || '',
      name: s.name,
      name_mr: s.nameMr || place?.name_mr,
      category: catSlug,
      category_slug: catSlug,
      best_time: place?.best_time,
      best_time_mr: place?.best_time_mr,
    });

    const foodItems = slugFood
      ? (isMr ? slugFood.mr : slugFood.en).slice(0, 3)
      : (isMr ? guidelines.nearbyCulinaryMr : guidelines.nearbyCulinaryEn).slice(0, 2);

    const visitorTips = (isMr ? guidelines.proTipsMr : guidelines.proTipsEn).slice(0, 2);

    const lat = s.latitude ?? place?.latitude;
    const lng = s.longitude ?? place?.longitude;
    const gpsText =
      typeof lat === 'number' && typeof lng === 'number'
        ? `${lat.toFixed(4)}°N, ${lng.toFixed(4)}°E`
        : isMr
          ? 'माहिती उपलब्ध नाही'
          : 'Not available';

    const guideUrl = s.placeSlug
      ? `https://explorepune-guide.vercel.app/places/${encodeURIComponent(s.placeSlug)}`
      : 'https://explorepune-guide.vercel.app/destinations';

    const mapsUrl =
      typeof lat === 'number' && typeof lng === 'number'
        ? `https://www.google.com/maps/search/?api=1&query=${lat},${lng}`
        : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${displayName}, Pune`)}`;

    const lastCheckedText =
      (place as any)?.last_checked || (place as any)?.updated_at || '';

    let distanceFromPrevKm: number | null = null;
    if (typeof lat === 'number' && typeof lng === 'number' && typeof prevLat === 'number' && typeof prevLng === 'number') {
      distanceFromPrevKm = Math.round(calculateDistanceKm(prevLat, prevLng, lat, lng) * 1.3 * 10) / 10;
    }
    if (typeof lat === 'number' && typeof lng === 'number') {
      prevLat = lat;
      prevLng = lng;
    }

    return {
      ...s,
      index: idx + 1,
      place,
      categoryLabel,
      name: displayName,
      hoursText,
      closureText,
      feeText,
      bestTimeText,
      transitText,
      storyText,
      foodItems,
      visitorTips,
      gpsText,
      guideUrl,
      mapsUrl,
      lastCheckedText,
      distanceFromPrevKm,
    };
  });
}

function getSlugImage(stop: ItineraryPdfStop, imageMap?: Record<string, string>): string | null {
  if (!imageMap) return null;
  if (stop.image_url && imageMap[stop.image_url]) return imageMap[stop.image_url];
  if (stop.placeSlug && imageMap[stop.placeSlug]) return imageMap[stop.placeSlug];
  if (stop.placeSlug && imageMap[`/images/places/${stop.placeSlug}.jpg`]) {
    return imageMap[`/images/places/${stop.placeSlug}.jpg`];
  }
  return null;
}

function getHeroImage(stops: EnrichedStop[], imageMap?: Record<string, string>): string | null {
  if (!imageMap) return null;
  if (imageMap['/images/pune-map-hero.jpg']) return imageMap['/images/pune-map-hero.jpg'];
  for (const s of stops) {
    const img = getSlugImage(s, imageMap);
    if (img) return img;
  }
  return null;
}

function buildCultureHighlights(stops: EnrichedStop[], isMr: boolean): Array<{ title: string; body: string }> {
  const cats = new Set(stops.map((s) => (s.category || s.place?.category_slug || '').toLowerCase()));
  const items: Array<{ title: string; body: string }> = [];

  if (cats.has('forts') || cats.has('heritage')) {
    items.push(
      isMr
        ? {
            title: 'मराठा शौर्य व पेशवेकालीन वारसा',
            body: 'सह्याद्रीच्या कड्यांवर उभे असलेले किल्ले आणि जुन्या पुण्यातील वाडे छत्रपती शिवाजी महाराज व पेशव्यांच्या वैभवशाली इतिहासाची साक्ष देतात.',
          }
        : {
            title: 'Maratha Valor & Peshwa Heritage',
            body: 'From rugged Sahyadri hill forts to Peshwa-era wadas in Kasba and Shaniwar Peth, Pune preserves centuries of Maratha statecraft and stone-and-timber architecture.',
          }
    );
  }

  if (cats.has('temples')) {
    items.push(
      isMr
        ? {
            title: 'गणेशोत्सव आणि भक्तिपरंपरा',
            body: 'पुणे हे सार्वजनिक गणेशोत्सवाचे जन्मस्थान आहे. मानाचे गणपती आणि प्राचीन लेणी मंदिरे शहराच्या आध्यात्मिक जीवनाचा केंद्रबिंदू आहेत.',
          }
        : {
            title: 'Devotion, Warkari & Ganeshotsav Traditions',
            body: 'Pune’s spiritual calendar blends centuries-old rock-cut caves, Warkari heritage, and the grand Ganeshotsav festival celebrated across the historic peths.',
          }
    );
  }

  items.push(
    isMr
      ? {
          title: 'पुणेरी खाद्यसंस्कृती व बाजारपेठा',
          body: 'लक्ष्मी रोड, तुळशीबाग आणि जुन्या पेठांमधील झणझणीत मिसळ पाव, थंडगार मस्तानी, बाकरवडी आणि आंब्याची बर्फी पुणेरी ओळखीचा अविभाज्य भाग आहेत.',
        }
      : {
          title: 'Puneri Culinary Soul & Historic Peths',
          body: 'Around Laxmi Road, Tulshibaug, and Narayan Peth, century-old eateries serve authentic Puneri Misal Pav, Mango Mastani, crispy Bhakarwadi, and classic Maharashtrian thalis.',
        }
  );

  items.push(
    isMr
      ? {
          title: 'स्थानिक प्रवास टिप्स',
          body: 'गड-किल्ल्यांवर सकाळी लवकर जाणे उत्तम; जुन्या शहरातील वाडे व मंदिरांसाठी पुणे मेट्रो किंवा PMPML बस वापरल्यास वाहतूक कोंडी टाळता येते.',
        }
      : {
          title: 'Smart Explorer Etiquette',
          body: 'Start fort visits early for cooler Sahyadri breezes, carry water and valid photo ID where required, and pair Pune Metro with PMPML buses inside the old city peths.',
        }
  );

  return items.slice(0, 4);
}

async function generateQrDataUrl(url: string): Promise<string | null> {
  try {
    return await QRCode.toDataURL(url, {
      width: 240,
      margin: 1,
      color: { dark: '#0F172A', light: '#FAF8F4' },
    });
  } catch {
    return null;
  }
}

// ============================================================================
// BROWSER HIGH-DPI TRAVEL-MAGAZINE CANVAS RENDERER (BOTH ENGLISH & MARATHI)
// ============================================================================
const PW = 1240; // A4 @ 220 DPI
const PH = 1754;
const M = 68;
const CW = PW - M * 2;
const FONT_STACK =
  '"Noto Sans Devanagari", "Kohinoor Devanagari", "Nirmala UI", "Inter", system-ui, -apple-system, sans-serif';

function roundedRectPath(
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

function drawWrapped(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  lineHeight: number,
  maxLines = 4
): number {
  const words = (text || '').split(/\s+/).filter(Boolean);
  if (words.length === 0) return 0;
  let line = '';
  let linesDrawn = 0;

  for (let i = 0; i < words.length; i++) {
    const testLine = line ? `${line} ${words[i]}` : words[i];
    if (ctx.measureText(testLine).width > maxWidth && line) {
      if (linesDrawn >= maxLines - 1) {
        let clipped = line;
        while (clipped.length > 3 && ctx.measureText(`${clipped}…`).width > maxWidth) {
          clipped = clipped.slice(0, -1);
        }
        ctx.fillText(`${clipped}…`, x, y + linesDrawn * lineHeight);
        return (linesDrawn + 1) * lineHeight;
      }
      ctx.fillText(line, x, y + linesDrawn * lineHeight);
      linesDrawn++;
      line = words[i];
    } else {
      line = testLine;
    }
  }
  if (line) {
    ctx.fillText(line, x, y + linesDrawn * lineHeight);
    linesDrawn++;
  }
  return linesDrawn * lineHeight;
}

function loadImg(src?: string | null): Promise<HTMLImageElement | null> {
  if (!src) return Promise.resolve(null);
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    const timer = setTimeout(() => resolve(null), 2000);
    img.onload = () => {
      clearTimeout(timer);
      resolve(img);
    };
    img.onerror = () => {
      clearTimeout(timer);
      resolve(null);
    };
    img.src = src;
  });
}

function drawCoverImage(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  x: number,
  y: number,
  w: number,
  h: number
) {
  const scale = Math.max(w / img.width, h / img.height);
  const sw = w / scale;
  const sh = h / scale;
  const sx = (img.width - sw) / 2;
  const sy = (img.height - sh) / 2;
  ctx.drawImage(img, sx, sy, sw, sh, x, y, w, h);
}

function drawFallbackBackdrop(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  accentColor: string
) {
  const g = ctx.createLinearGradient(x, y, x + w, y + h);
  g.addColorStop(0, PALETTE.navy);
  g.addColorStop(0.55, PALETTE.teal);
  g.addColorStop(1, accentColor);
  ctx.fillStyle = g;
  ctx.fillRect(x, y, w, h);

  // Subtle decorative mountain silhouette
  ctx.fillStyle = 'rgba(255,255,255,0.08)';
  ctx.beginPath();
  ctx.moveTo(x, y + h);
  ctx.lineTo(x + w * 0.25, y + h * 0.48);
  ctx.lineTo(x + w * 0.52, y + h * 0.72);
  ctx.lineTo(x + w * 0.78, y + h * 0.36);
  ctx.lineTo(x + w, y + h * 0.65);
  ctx.lineTo(x + w, y + h);
  ctx.closePath();
  ctx.fill();
}

function drawMagazineHeaderFooter(
  ctx: CanvasRenderingContext2D,
  sectionLabel: string,
  pageNum: number,
  totalPages: number,
  isMr: boolean
) {
  ctx.fillStyle = PALETTE.ivory;
  ctx.fillRect(0, 0, PW, PH);

  // Top editorial bar
  ctx.fillStyle = PALETTE.navy;
  ctx.fillRect(0, 0, PW, 88);
  ctx.fillStyle = PALETTE.orange;
  ctx.fillRect(0, 88, PW, 5);

  ctx.fillStyle = PALETTE.goldLight;
  ctx.font = `700 18px ${FONT_STACK}`;
  ctx.fillText('EXPLORE PUNE  •  TRAVEL EDITION', M, 38);

  ctx.fillStyle = '#FFFFFF';
  ctx.font = `800 24px ${FONT_STACK}`;
  ctx.fillText(sectionLabel, M, 68);

  ctx.textAlign = 'right';
  ctx.fillStyle = '#CBD5E1';
  ctx.font = `600 20px ${FONT_STACK}`;
  ctx.fillText(
    isMr ? `पान ${pageNum} / ${totalPages}` : `Page ${pageNum} of ${totalPages}`,
    PW - M,
    56
  );
  ctx.textAlign = 'left';

  // Footer
  ctx.strokeStyle = PALETTE.border;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(M, PH - 78);
  ctx.lineTo(PW - M, PH - 78);
  ctx.stroke();

  ctx.fillStyle = PALETTE.muted;
  ctx.font = `600 18px ${FONT_STACK}`;
  ctx.fillText(
    isMr
      ? 'मदत: ११२ (पोलीस) • १०८ (रुग्णवाहिका) • १९२६ (वन विभाग)  |  explorepune-guide.vercel.app'
      : 'Helplines: 112 (Police) • 108 (Ambulance) • 1926 (Forest)  |  explorepune-guide.vercel.app',
    M,
    PH - 40
  );
}

function addCanvasUrlLink(
  doc: jsPDF,
  px: number,
  py: number,
  pw: number,
  ph: number,
  url: string
): void {
  const sx = 210 / PW;
  const sy = 297 / PH;
  doc.link(px * sx, py * sy, pw * sx, ph * sy, { url });
}

function addCanvasPageLink(
  doc: jsPDF,
  px: number,
  py: number,
  pw: number,
  ph: number,
  pageNumber: number
): void {
  const sx = 210 / PW;
  const sy = 297 / PH;
  doc.link(px * sx, py * sy, pw * sx, ph * sy, { pageNumber });
}

function buildGoogleMapsRouteUrl(stops: EnrichedStop[]): string {
  const coords = stops
    .map((s) => {
      const lat = s.latitude ?? s.place?.latitude;
      const lng = s.longitude ?? s.place?.longitude;
      return typeof lat === 'number' && typeof lng === 'number' ? `${lat},${lng}` : null;
    })
    .filter((v): v is string => Boolean(v));

  if (coords.length === 0) {
    return 'https://www.google.com/maps/search/?api=1&query=Pune,+Maharashtra';
  }
  if (coords.length === 1) {
    return `https://www.google.com/maps/search/?api=1&query=${coords[0]}`;
  }
  const origin = coords[0];
  const destination = coords[coords.length - 1];
  const waypoints = coords.slice(1, -1).join('|');
  return waypoints
    ? `https://www.google.com/maps/dir/?api=1&origin=${origin}&destination=${destination}&waypoints=${encodeURIComponent(waypoints)}`
    : `https://www.google.com/maps/dir/?api=1&origin=${origin}&destination=${destination}`;
}

async function buildMagazineCanvasPdf(
  data: ItineraryPdfData,
  stops: EnrichedStop[],
  lang: PdfLanguage,
  options?: PdfGenerationOptions
): Promise<jsPDF> {
  const isMr = lang === 'mr';
  const edition: PdfEdition = options?.edition === 'memory' ? 'memory' : 'travel';
  const travelers = Math.max(1, data.travelersCount || 1);
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4', compress: true });

  const stopPages = Math.ceil(stops.length / 2);
  // Travel Edition: Cover (1) + Overview/Map/Timeline (1) + Stop Spreads + Culture/Budget/Checklist (1) + Closing (1)
  // Memory Edition: Cover (1) + Photo Memory Spreads + Keepsake Closing (1)
  const totalPages = edition === 'memory' ? 2 + Math.max(1, stopPages) : 4 + Math.max(0, stopPages);

  // Preload images & QR code
  const heroSrc = getHeroImage(stops, options?.imageMap);
  const [heroImg, logoImg, qrDataUrl] = await Promise.all([
    loadImg(heroSrc),
    loadImg('/assets/explore-pune-logo.png'),
    generateQrDataUrl('https://explorepune-guide.vercel.app/planner'),
  ]);
  const qrImg = await loadImg(qrDataUrl);

  const stopImgs = new Map<number, HTMLImageElement | null>();
  await Promise.all(
    stops.map(async (s) => {
      const b64 = getSlugImage(s, options?.imageMap);
      stopImgs.set(s.index, await loadImg(b64));
    })
  );

  const makePage = () => {
    const canvas = document.createElement('canvas');
    canvas.width = PW;
    canvas.height = PH;
    const ctx = canvas.getContext('2d')!;
    return { canvas, ctx };
  };

  // =========================================================================
  // PAGE 1: CINEMATIC TRAVEL MAGAZINE COVER
  // =========================================================================
  {
    const { canvas, ctx } = makePage();
    if (heroImg) {
      drawCoverImage(ctx, heroImg, 0, 0, PW, PH * 0.72);
    } else {
      drawFallbackBackdrop(ctx, 0, 0, PW, PH * 0.72, PALETTE.orange);
    }

    // Layered magazine scrim
    const scrim = ctx.createLinearGradient(0, 0, 0, PH);
    scrim.addColorStop(0, 'rgba(15, 23, 42, 0.72)');
    scrim.addColorStop(0.38, 'rgba(15, 23, 42, 0.28)');
    scrim.addColorStop(0.65, 'rgba(15, 23, 42, 0.94)');
    scrim.addColorStop(1, '#0B1324');
    ctx.fillStyle = scrim;
    ctx.fillRect(0, 0, PW, PH);

    // Top branding pill & logo
    if (logoImg) {
      ctx.save();
      roundedRectPath(ctx, M, 58, 72, 72, 16);
      ctx.clip();
      ctx.drawImage(logoImg, M, 58, 72, 72);
      ctx.restore();
    }

    const brandX = logoImg ? M + 92 : M;
    ctx.fillStyle = '#FFFFFF';
    ctx.font = `800 30px ${FONT_STACK}`;
    ctx.fillText('EXPLORE PUNE', brandX, 92);
    ctx.fillStyle = PALETTE.goldLight;
    ctx.font = `600 19px ${FONT_STACK}`;
    ctx.fillText(
      edition === 'memory'
        ? isMr
          ? 'आठवणींचा प्रवास संग्रह (MEMORY EDITION)'
          : 'PERSONALIZED MEMORY EDITION'
        : isMr
          ? 'पुणे जिल्हा प्रवास मार्गदर्शिका (TRAVEL EDITION)'
          : 'PERSONALIZED TRAVEL EDITION',
      brandX,
      122
    );

    // Sunset orange & gold editorial accent rule
    ctx.fillStyle = PALETTE.orange;
    ctx.fillRect(M, 890, 220, 8);
    ctx.fillStyle = PALETTE.gold;
    ctx.fillRect(M + 132, 890, 44, 8);

    ctx.fillStyle = PALETTE.goldLight;
    ctx.font = `800 24px ${FONT_STACK}`;
    ctx.fillText(isMr ? 'माझी पुणे सफर' : 'MY PUNE JOURNEY', M, 946);

    ctx.fillStyle = '#FFFFFF';
    ctx.font = `800 64px ${FONT_STACK}`;
    const coverTitle = isMr
      ? data.planTitleMr || data.planTitle || 'पुणे सहल आराखडा'
      : data.planTitle || 'Explore Pune Journey';
    const titleH = drawWrapped(ctx, coverTitle, M, 1022, CW, 78, 2);

    ctx.fillStyle = '#CBD5E1';
    ctx.font = `500 28px ${FONT_STACK}`;
    const subTag = isMr ? 'शोधा. अनुभवा. जगा.' : 'Discover. Explore. Experience.';
    ctx.fillText(subTag, M, 1030 + titleH + 14);

    // Magazine stats strip on cover
    const stripY = 1235;
    const cards = [
      {
        label: isMr ? 'निवडलेली ठिकाणे' : 'DESTINATIONS',
        val: `${stops.length} ${isMr ? 'स्थळे' : 'Stops'}`,
        accent: PALETTE.orange,
      },
      {
        label: isMr ? 'एकूण कालावधी' : 'DURATION',
        val: formatDuration(data.totalDurationMinutes, isMr),
        accent: PALETTE.teal,
      },
      {
        label: isMr ? 'प्रवास अंतर' : 'ROUTE DISTANCE',
        val: data.totalDistanceKm ? `${data.totalDistanceKm} km` : formatModeLabel(data.travelMode, isMr),
        accent: PALETTE.gold,
      },
      {
        label: isMr ? 'प्रवासी व दिनांक' : 'TRAVELERS & DATES',
        val: `${travelers} ${isMr ? 'प्रवासी' : travelers === 1 ? 'Traveler' : 'Travelers'} • ${data.startDate || 'Pune'}${data.endDate ? ` – ${data.endDate}` : ''}`,
        accent: '#38BDF8',
      },
    ];
    const cw = (CW - 48) / 2;
    cards.forEach((c, idx) => {
      const col = idx % 2;
      const row = Math.floor(idx / 2);
      const bx = M + col * (cw + 48);
      const by = stripY + row * 124;

      ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
      roundedRectPath(ctx, bx, by, cw, 104, 18);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.fillStyle = c.accent;
      ctx.fillRect(bx + 20, by + 22, 6, 60);

      ctx.fillStyle = '#94A3B8';
      ctx.font = `700 17px ${FONT_STACK}`;
      ctx.fillText(c.label, bx + 40, by + 40);

      ctx.fillStyle = '#FFFFFF';
      ctx.font = `800 26px ${FONT_STACK}`;
      drawWrapped(ctx, c.val, bx + 40, by + 78, cw - 56, 30, 1);
    });

    // Stylized route preview strip at bottom of cover
    const routeY = 1535;
    ctx.fillStyle = 'rgba(15, 118, 110, 0.25)';
    roundedRectPath(ctx, M, routeY, CW, 128, 20);
    ctx.fill();
    ctx.strokeStyle = 'rgba(45, 212, 191, 0.35)';
    ctx.stroke();

    ctx.fillStyle = '#5EEAD4';
    ctx.font = `700 18px ${FONT_STACK}`;
    ctx.fillText(
      isMr ? 'सहल क्रमवारी' : 'ROUTE SEQUENCE PREVIEW',
      M + 26,
      routeY + 36
    );

    const previewStops = stops.slice(0, 5);
    const stepW = (CW - 52) / Math.max(1, previewStops.length);
    previewStops.forEach((s, idx) => {
      const px = M + 26 + idx * stepW;
      if (idx < previewStops.length - 1) {
        ctx.strokeStyle = 'rgba(251, 191, 36, 0.65)';
        ctx.lineWidth = 3;
        ctx.setLineDash([6, 5]);
        ctx.beginPath();
        ctx.moveTo(px + 30, routeY + 72);
        ctx.lineTo(px + stepW - 8, routeY + 72);
        ctx.stroke();
        ctx.setLineDash([]);
      }
      ctx.beginPath();
      ctx.arc(px + 16, routeY + 72, 15, 0, Math.PI * 2);
      ctx.fillStyle = PALETTE.orange;
      ctx.fill();
      ctx.fillStyle = '#FFFFFF';
      ctx.font = `800 16px ${FONT_STACK}`;
      ctx.fillText(String(s.index), px + 11, routeY + 78);

      ctx.fillStyle = '#E2E8F0';
      ctx.font = `600 16px ${FONT_STACK}`;
      drawWrapped(ctx, s.name, px, routeY + 108, stepW - 14, 20, 1);
    });

    doc.addImage(canvas.toDataURL('image/jpeg', 0.9), 'JPEG', 0, 0, 210, 297);
  }

  if (edition === 'memory') {
    // =======================================================================
    // MEMORY EDITION: PHOTO MEMORIES & STORY SPREADS (2 PER PAGE)
    // =======================================================================
    const memPages = Math.max(1, stopPages);
    for (let pIdx = 0; pIdx < memPages; pIdx++) {
      const pageStops = stops.slice(pIdx * 2, pIdx * 2 + 2);
      const { canvas, ctx } = makePage();
      drawMagazineHeaderFooter(
        ctx,
        isMr ? 'प्रवास आठवणी व छायाचित्रे' : 'TRAVEL MEMORIES & PHOTO STORIES',
        2 + pIdx,
        totalPages,
        isMr
      );

      let cy = 128;
      const cardH = 730;
      const cardLinks: Array<{ x: number; y: number; w: number; h: number; url: string }> = [];

      pageStops.forEach((s) => {
        ctx.fillStyle = PALETTE.card;
        roundedRectPath(ctx, M, cy, CW, cardH, 22);
        ctx.fill();
        ctx.strokeStyle = PALETTE.border;
        ctx.lineWidth = 2;
        ctx.stroke();

        const img = stopImgs.get(s.index);
        const photoH = 340;
        ctx.save();
        roundedRectPath(ctx, M + 22, cy + 22, CW - 44, photoH, 16);
        ctx.clip();
        if (img) {
          drawCoverImage(ctx, img, M + 22, cy + 22, CW - 44, photoH);
        } else {
          drawFallbackBackdrop(ctx, M + 22, cy + 22, CW - 44, photoH, PALETTE.teal);
        }
        ctx.restore();

        ctx.fillStyle = PALETTE.navy;
        ctx.font = `800 30px ${FONT_STACK}`;
        drawWrapped(ctx, `${s.index}. ${s.name}`, M + 28, cy + photoH + 64, CW - 280, 34, 1);

        // Clickable Explore Guide pill
        const btnX = PW - M - 230;
        const btnY = cy + photoH + 34;
        ctx.fillStyle = PALETTE.tealLight;
        roundedRectPath(ctx, btnX, btnY, 204, 38, 19);
        ctx.fill();
        ctx.fillStyle = PALETTE.teal;
        ctx.font = `800 15px ${FONT_STACK}`;
        ctx.fillText(isMr ? 'संपूर्ण माहिती ↗' : 'Explore Guide ↗', btnX + 36, btnY + 25);
        cardLinks.push({ x: btnX, y: btnY, w: 204, h: 38, url: s.guideUrl });

        ctx.fillStyle = PALETTE.muted;
        ctx.font = `500 19px ${FONT_STACK}`;
        drawWrapped(ctx, s.storyText, M + 28, cy + photoH + 104, CW - 56, 26, 3);

        // Lined Memories & Reflections box
        const memY = cy + photoH + 206;
        ctx.fillStyle = PALETTE.cardSoft;
        roundedRectPath(ctx, M + 22, memY, CW - 44, 140, 14);
        ctx.fill();
        ctx.fillStyle = PALETTE.gold;
        ctx.font = `800 15px ${FONT_STACK}`;
        ctx.fillText(isMr ? 'या ठिकाणच्या खास आठवणी:' : 'MEMORIES & PERSONAL NOTES:', M + 40, memY + 30);
        ctx.strokeStyle = PALETTE.border;
        ctx.lineWidth = 1.5;
        for (let lineIdx = 0; lineIdx < 2; lineIdx++) {
          const ly = memY + 68 + lineIdx * 38;
          ctx.beginPath();
          ctx.moveTo(M + 40, ly);
          ctx.lineTo(PW - M - 40, ly);
          ctx.stroke();
        }

        cy += cardH + 36;
      });

      doc.addPage();
      doc.addImage(canvas.toDataURL('image/jpeg', 0.9), 'JPEG', 0, 0, 210, 297);
      for (const lnk of cardLinks) {
        addCanvasUrlLink(doc, lnk.x, lnk.y, lnk.w, lnk.h, lnk.url);
      }
    }
  } else {
  // =========================================================================
  // PAGE 2: TRIP OVERVIEW, CLICKABLE TOC, ROUTE MAP & TIMELINE
  // =========================================================================
  {
    const { canvas, ctx } = makePage();
    drawMagazineHeaderFooter(
      ctx,
      isMr ? 'सहल आढावा, मार्ग नकाशा व वेळापत्रक' : 'TRIP OVERVIEW, ROUTE MAP & TIMELINE',
      2,
      totalPages,
      isMr
    );

    let y = 124;
    const endLabel =
      data.endLocationName ||
      stops[stops.length - 1]?.name ||
      data.startLocationName;

    // Clickable Table of Contents strip
    const tocItems = [
      { label: isMr ? '१. मार्ग नकाशा' : '1. Route Map', page: 2 },
      { label: isMr ? '२. ठिकाणे व वेळापत्रक' : '2. Day-wise Itinerary', page: 3 },
      { label: isMr ? '३. वाहतूक, खर्च व यादी' : '3. Transit, Budget & Checklist', page: totalPages - 1 },
      { label: isMr ? '४. सारांश व QR' : '4. Summary & QR', page: totalPages },
    ];
    const tocLinks: Array<{ x: number; y: number; w: number; h: number; page: number }> = [];
    const tw = (CW - 36) / 4;
    tocItems.forEach((item, idx) => {
      const tx = M + idx * (tw + 12);
      ctx.fillStyle = PALETTE.cardSoft;
      roundedRectPath(ctx, tx, y, tw, 40, 10);
      ctx.fill();
      ctx.strokeStyle = PALETTE.border;
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.fillStyle = PALETTE.teal;
      ctx.font = `700 14px ${FONT_STACK}`;
      drawWrapped(ctx, item.label, tx + 12, y + 25, tw - 24, 18, 1);
      tocLinks.push({ x: tx, y, w: tw, h: 40, page: item.page });
    });

    y += 54;

    // Overview 4-card strip
    const sumCards = [
      { label: isMr ? 'सुरुवात ते शेवट' : 'START → END', val: `${data.startLocationName} → ${endLabel}` },
      { label: isMr ? 'प्रवास माध्यम' : 'TRAVEL MODE', val: formatModeLabel(data.travelMode, isMr) },
      {
        label: isMr ? 'सत्यापित प्रवेश शुल्क' : 'VERIFIED ENTRY FEES',
        val: `₹${data.estimatedCost || 0} (${stops.length} ${isMr ? 'स्थळे' : 'stops'})`,
      },
      {
        label: isMr ? 'आवड व प्राधान्ये' : 'PREFERENCES',
        val: (data.preferences && data.preferences.length > 0 ? data.preferences.slice(0, 2).join(', ') : formatDuration(data.totalDurationMinutes, isMr)),
      },
    ];
    const sw = (CW - 36) / 2;
    sumCards.forEach((sc, idx) => {
      const col = idx % 2;
      const row = Math.floor(idx / 2);
      const bx = M + col * (sw + 36);
      const by = y + row * 94;
      ctx.fillStyle = PALETTE.card;
      roundedRectPath(ctx, bx, by, sw, 80, 14);
      ctx.fill();
      ctx.strokeStyle = PALETTE.border;
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.fillStyle = PALETTE.teal;
      ctx.font = `700 16px ${FONT_STACK}`;
      ctx.fillText(sc.label, bx + 18, by + 28);
      ctx.fillStyle = PALETTE.ink;
      ctx.font = `700 20px ${FONT_STACK}`;
      drawWrapped(ctx, sc.val, bx + 18, by + 58, sw - 36, 24, 1);
    });

    y += 206;

    // Coordinate Route Map Card
    const mapH = 470;
    ctx.fillStyle = PALETTE.card;
    roundedRectPath(ctx, M, y, CW, mapH, 18);
    ctx.fill();
    ctx.strokeStyle = PALETTE.border;
    ctx.stroke();

    ctx.fillStyle = PALETTE.navy;
    ctx.font = `800 22px ${FONT_STACK}`;
    ctx.fillText(
      isMr ? 'भौगोलिक सहल मार्ग नकाशा (अंतर व क्रम)' : 'COORDINATE ROUTE VISUALIZATION',
      M + 24,
      y + 38
    );

    // Clickable Google Maps Route Button
    const routeUrl = buildGoogleMapsRouteUrl(stops);
    const gmapBtnX = PW - M - 260;
    const gmapBtnY = y + 18;
    ctx.fillStyle = PALETTE.teal;
    roundedRectPath(ctx, gmapBtnX, gmapBtnY, 236, 38, 19);
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.font = `800 15px ${FONT_STACK}`;
    ctx.fillText(isMr ? 'Google Maps मार्ग पहा ↗' : 'Open Route in Maps ↗', gmapBtnX + 24, gmapBtnY + 24);

    ctx.fillStyle = PALETTE.muted;
    ctx.font = `600 16px ${FONT_STACK}`;
    ctx.fillText(
      isMr
        ? 'टीप: सत्यापित निर्देशांकांवर आधारित अंदाजित रस्ते अंतर (१.३x)'
        : `Schematic coordinate map • Road-adjusted estimates (1.3x) • Total: ${data.totalDistanceKm || 0} km`,
      M + 24,
      y + 64
    );

    // Plot coordinates
    const mapX = M + 28;
    const mapY = y + 82;
    const mapW = CW - 56;
    const mapPlotH = mapH - 108;

    ctx.fillStyle = '#F1F5F9';
    roundedRectPath(ctx, mapX, mapY, mapW, mapPlotH, 14);
    ctx.fill();

    // Grid lines inside map
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.25)';
    ctx.lineWidth = 1;
    for (let gx = mapX + 50; gx < mapX + mapW; gx += 60) {
      ctx.beginPath();
      ctx.moveTo(gx, mapY);
      ctx.lineTo(gx, mapY + mapPlotH);
      ctx.stroke();
    }
    for (let gy = mapY + 50; gy < mapY + mapPlotH; gy += 60) {
      ctx.beginPath();
      ctx.moveTo(mapX, gy);
      ctx.lineTo(mapX + mapW, gy);
      ctx.stroke();
    }

    const validCoords = stops
      .map((s) => ({
        stop: s,
        lat: s.latitude ?? s.place?.latitude,
        lng: s.longitude ?? s.place?.longitude,
      }))
      .filter((c): c is { stop: EnrichedStop; lat: number; lng: number } => typeof c.lat === 'number' && typeof c.lng === 'number');

    if (validCoords.length > 0) {
      const minLat = Math.min(...validCoords.map((c) => c.lat));
      const maxLat = Math.max(...validCoords.map((c) => c.lat));
      const minLng = Math.min(...validCoords.map((c) => c.lng));
      const maxLng = Math.max(...validCoords.map((c) => c.lng));
      const pad = 72;
      const pts = validCoords.map((c, idx) => {
        const px =
          maxLng - minLng > 0.0005
            ? mapX + pad + ((c.lng - minLng) / (maxLng - minLng)) * (mapW - pad * 2)
            : mapX + pad + (idx / Math.max(1, validCoords.length - 1)) * (mapW - pad * 2);
        const py =
          maxLat - minLat > 0.0005
            ? mapY + pad + (1 - (c.lat - minLat) / (maxLat - minLat)) * (mapPlotH - pad * 2)
            : mapY + mapPlotH / 2 + (idx % 2 === 0 ? -35 : 35);
        return { ...c, x: px, y: py };
      });

      // Anti-overlap pass
      for (let it = 0; it < 20; it++) {
        for (let i = 0; i < pts.length; i++) {
          for (let j = i + 1; j < pts.length; j++) {
            const dx = pts[j].x - pts[i].x;
            const dy = pts[j].y - pts[i].y;
            const d = Math.hypot(dx, dy) || 1;
            if (d < 220) {
              const push = (220 - d) * 0.35;
              pts[i].x = Math.max(mapX + 60, Math.min(mapX + mapW - 60, pts[i].x - (dx / d) * push));
              pts[i].y = Math.max(mapY + 46, Math.min(mapY + mapPlotH - 46, pts[i].y - (dy / d) * push));
              pts[j].x = Math.max(mapX + 60, Math.min(mapX + mapW - 60, pts[j].x + (dx / d) * push));
              pts[j].y = Math.max(mapY + 46, Math.min(mapY + mapPlotH - 46, pts[j].y + (dy / d) * push));
            }
          }
        }
      }

      // Draw connecting route lines
      for (let i = 0; i < pts.length - 1; i++) {
        const a = pts[i];
        const b = pts[i + 1];
        ctx.strokeStyle = PALETTE.teal;
        ctx.lineWidth = 4;
        ctx.setLineDash([8, 6]);
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
        ctx.setLineDash([]);

        const distKm = b.stop.distanceFromPrevKm;
        if (distKm !== null) {
          const mx = (a.x + b.x) / 2;
          const my = (a.y + b.y) / 2;
          const tag = `${distKm} km`;
          ctx.font = `700 14px ${FONT_STACK}`;
          const tw = ctx.measureText(tag).width + 16;
          ctx.fillStyle = '#FFFFFF';
          roundedRectPath(ctx, mx - tw / 2, my - 13, tw, 24, 12);
          ctx.fill();
          ctx.strokeStyle = PALETTE.teal;
          ctx.lineWidth = 1.5;
          ctx.stroke();
          ctx.fillStyle = PALETTE.teal;
          ctx.fillText(tag, mx - tw / 2 + 8, my + 4);
        }
      }

      // Draw numbered markers
      for (const pt of pts) {
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, 18, 0, Math.PI * 2);
        ctx.fillStyle = PALETTE.orange;
        ctx.fill();
        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = 3;
        ctx.stroke();

        ctx.fillStyle = '#FFFFFF';
        ctx.font = `800 16px ${FONT_STACK}`;
        const label = String(pt.stop.index);
        ctx.fillText(label, pt.x - ctx.measureText(label).width / 2, pt.y + 6);

        ctx.fillStyle = PALETTE.navy;
        ctx.font = `700 15px ${FONT_STACK}`;
        drawWrapped(ctx, pt.stop.name, pt.x - 62, pt.y + 34, 130, 18, 1);
      }

      // Compass N indicator
      ctx.fillStyle = PALETTE.navy;
      ctx.font = `800 16px ${FONT_STACK}`;
      ctx.fillText('N ↑', mapX + mapW - 46, mapY + 28);
    }

    y += mapH + 26;

    // Vertical Itinerary Timeline
    ctx.fillStyle = PALETTE.navy;
    ctx.font = `800 24px ${FONT_STACK}`;
    ctx.fillText(isMr ? 'वेळेनुसार सहल वेळापत्रक' : 'DAY-WISE ITINERARY TIMELINE', M, y + 20);
    y += 40;

    const timelineStops = stops.slice(0, 7);
    const rowH = Math.min(108, Math.floor((PH - 110 - y) / Math.max(1, timelineStops.length)));
    timelineStops.forEach((s, idx) => {
      const ry = y + idx * rowH;
      if (idx < timelineStops.length - 1) {
        ctx.strokeStyle = PALETTE.teal;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(M + 22, ry + 32);
        ctx.lineTo(M + 22, ry + rowH + 14);
        ctx.stroke();
      }

      ctx.beginPath();
      ctx.arc(M + 22, ry + 26, 18, 0, Math.PI * 2);
      ctx.fillStyle = idx === 0 ? PALETTE.orange : PALETTE.teal;
      ctx.fill();
      ctx.fillStyle = '#FFFFFF';
      ctx.font = `800 17px ${FONT_STACK}`;
      ctx.fillText(String(s.index), M + 17, ry + 32);

      ctx.fillStyle = PALETTE.card;
      roundedRectPath(ctx, M + 56, ry + 4, CW - 56, rowH - 12, 14);
      ctx.fill();
      ctx.strokeStyle = PALETTE.border;
      ctx.lineWidth = 1.5;
      ctx.stroke();

      const timeStr =
        s.arrivalTime && s.departureTime
          ? `${s.arrivalTime} – ${s.departureTime}`
          : `${s.visitMinutes}m`;
      ctx.fillStyle = PALETTE.orange;
      ctx.font = `700 17px ${FONT_STACK}`;
      ctx.fillText(timeStr, M + 74, ry + 30);

      ctx.fillStyle = PALETTE.navy;
      ctx.font = `800 21px ${FONT_STACK}`;
      drawWrapped(ctx, s.name, M + 280, ry + 30, CW - 430, 24, 1);

      ctx.fillStyle = PALETTE.muted;
      ctx.font = `600 16px ${FONT_STACK}`;
      drawWrapped(
        ctx,
        `${s.categoryLabel}  •  ${s.feeText}  •  ${s.transitText}`,
        M + 74,
        ry + 58,
        CW - 220,
        20,
        1
      );
    });

    doc.addPage();
    doc.addImage(canvas.toDataURL('image/jpeg', 0.9), 'JPEG', 0, 0, 210, 297);
    addCanvasUrlLink(doc, gmapBtnX, gmapBtnY, 236, 38, routeUrl);
    for (const tl of tocLinks) {
      addCanvasPageLink(doc, tl.x, tl.y, tl.w, tl.h, tl.page);
    }
  }

  // =========================================================================
  // PAGES 3..N: DESTINATION MAGAZINE PROFILES (2 PER PAGE, ALTERNATING LAYOUT)
  // =========================================================================
  for (let pIdx = 0; pIdx < stopPages; pIdx++) {
    const pageStops = stops.slice(pIdx * 2, pIdx * 2 + 2);
    const { canvas, ctx } = makePage();
    drawMagazineHeaderFooter(
      ctx,
      isMr ? 'निवडलेल्या ठिकाणांची सविस्तर माहिती व खाद्यसंस्कृती' : 'DESTINATION PROFILES & LOCAL FOOD',
      3 + pIdx,
      totalPages,
      isMr
    );

    let cy = 122;
    const cardH = 740;
    const stopCardLinks: Array<{ x: number; y: number; w: number; h: number; url: string }> = [];

    pageStops.forEach((s, localIdx) => {
      ctx.fillStyle = PALETTE.card;
      roundedRectPath(ctx, M, cy, CW, cardH, 22);
      ctx.fill();
      ctx.strokeStyle = PALETTE.border;
      ctx.lineWidth = 2;
      ctx.stroke();

      const img = stopImgs.get(s.index);
      const isHeroTop = (pIdx + localIdx) % 2 === 0;

      let contentX = M + 28;
      let contentY = cy + 28;
      let contentW = CW - 56;

      if (isHeroTop) {
        // Layout A: Wide cinematic photo banner on top
        const bannerH = 230;
        ctx.save();
        roundedRectPath(ctx, M + 20, cy + 20, CW - 40, bannerH, 16);
        ctx.clip();
        if (img) {
          drawCoverImage(ctx, img, M + 20, cy + 20, CW - 40, bannerH);
        } else {
          drawFallbackBackdrop(ctx, M + 20, cy + 20, CW - 40, bannerH, PALETTE.gold);
        }
        ctx.restore();

        // Stop badge overlay
        ctx.fillStyle = PALETTE.orange;
        roundedRectPath(ctx, M + 36, cy + 36, 148, 36, 18);
        ctx.fill();
        ctx.fillStyle = '#FFFFFF';
        ctx.font = `800 17px ${FONT_STACK}`;
        ctx.fillText(isMr ? `थांबा क्र. ${s.index}` : `STOP #${s.index}`, M + 54, cy + 60);

        contentY = cy + bannerH + 46;
      } else {
        // Layout B: Split left photo + right editorial column
        const photoW = 360;
        const photoH = 310;
        ctx.save();
        roundedRectPath(ctx, M + 20, cy + 24, photoW, photoH, 16);
        ctx.clip();
        if (img) {
          drawCoverImage(ctx, img, M + 20, cy + 24, photoW, photoH);
        } else {
          drawFallbackBackdrop(ctx, M + 20, cy + 24, photoW, photoH, PALETTE.teal);
        }
        ctx.restore();

        ctx.fillStyle = PALETTE.teal;
        roundedRectPath(ctx, M + 34, cy + 38, 140, 34, 17);
        ctx.fill();
        ctx.fillStyle = '#FFFFFF';
        ctx.font = `800 16px ${FONT_STACK}`;
        ctx.fillText(isMr ? `थांबा क्र. ${s.index}` : `STOP #${s.index}`, M + 50, cy + 61);

        contentX = M + photoW + 44;
        contentY = cy + 44;
        contentW = CW - photoW - 72;
      }

      // Category & Timing Pill
      ctx.fillStyle = PALETTE.tealLight;
      roundedRectPath(ctx, contentX, contentY - 22, 230, 30, 15);
      ctx.fill();
      ctx.fillStyle = PALETTE.teal;
      ctx.font = `700 15px ${FONT_STACK}`;
      drawWrapped(ctx, s.categoryLabel, contentX + 12, contentY - 2, 206, 18, 1);

      if (s.arrivalTime && s.departureTime) {
        ctx.fillStyle = PALETTE.orange;
        ctx.font = `700 17px ${FONT_STACK}`;
        ctx.fillText(`${s.arrivalTime} – ${s.departureTime}`, contentX + 244, contentY - 2);
      }

      // Title
      ctx.fillStyle = PALETTE.navy;
      ctx.font = `800 30px ${FONT_STACK}`;
      const tH = drawWrapped(ctx, s.name, contentX, contentY + 38, contentW, 36, 2);

      // Story / History
      ctx.fillStyle = PALETTE.muted;
      ctx.font = `500 19px ${FONT_STACK}`;
      const storyY = contentY + 46 + tH;
      drawWrapped(ctx, s.storyText, contentX, storyY, contentW, 26, isHeroTop ? 3 : 5);

      // Full-width lower metadata + Famous Food + Tips band
      const lowerY = isHeroTop ? cy + 460 : cy + 362;
      ctx.fillStyle = PALETTE.cardSoft;
      roundedRectPath(ctx, M + 20, lowerY, CW - 40, 108, 14);
      ctx.fill();

      const metaCols = [
        { k: isMr ? 'वेळ' : 'HOURS', v: s.hoursText },
        { k: isMr ? 'प्रवेश शुल्क' : 'ENTRY FEE', v: s.feeText },
        { k: isMr ? 'उत्तम वेळ' : 'BEST TIME', v: s.bestTimeText },
        {
          k: isMr ? 'अंतर / प्रवास' : 'TRANSIT',
          v: s.distanceFromPrevKm !== null ? `${s.distanceFromPrevKm} km • ${s.transitText}` : s.transitText,
        },
      ];
      const mw = (CW - 80) / 2;
      metaCols.forEach((mc, mIdx) => {
        const col = mIdx % 2;
        const row = Math.floor(mIdx / 2);
        const mx = M + 38 + col * (mw + 16);
        const my = lowerY + 28 + row * 46;
        ctx.fillStyle = PALETTE.teal;
        ctx.font = `800 15px ${FONT_STACK}`;
        ctx.fillText(`${mc.k}:`, mx, my);
        ctx.fillStyle = PALETTE.ink;
        ctx.font = `600 16px ${FONT_STACK}`;
        drawWrapped(ctx, mc.v, mx + 98, my, mw - 104, 20, 1);
      });

      // Famous Food & Visitor Tips strip + Clickable Guide/Maps Links
      const foodY = lowerY + 128;
      ctx.fillStyle = PALETTE.orangeLight;
      roundedRectPath(ctx, M + 20, foodY, CW - 40, cy + cardH - foodY - 20, 14);
      ctx.fill();

      ctx.fillStyle = PALETTE.orange;
      ctx.font = `800 17px ${FONT_STACK}`;
      ctx.fillText(
        isMr ? 'जवळचे प्रसिद्ध खाद्यपदार्थ आणि टिप्स' : 'FAMOUS NEARBY FOOD & VISITOR TIPS',
        M + 38,
        foodY + 28
      );

      // Clickable Guide & Maps Pills on right side of strip
      const guideBtnX = PW - M - 386;
      const mapsBtnX = PW - M - 204;
      const linkBtnY = foodY + 10;

      ctx.fillStyle = PALETTE.teal;
      roundedRectPath(ctx, guideBtnX, linkBtnY, 172, 30, 15);
      ctx.fill();
      ctx.fillStyle = '#FFFFFF';
      ctx.font = `800 13px ${FONT_STACK}`;
      ctx.fillText(isMr ? 'माहिती पृष्ठ ↗' : 'Guide Page ↗', guideBtnX + 28, linkBtnY + 20);
      stopCardLinks.push({ x: guideBtnX, y: linkBtnY, w: 172, h: 30, url: s.guideUrl });

      ctx.fillStyle = PALETTE.navy;
      roundedRectPath(ctx, mapsBtnX, linkBtnY, 166, 30, 15);
      ctx.fill();
      ctx.fillStyle = '#FFFFFF';
      ctx.font = `800 13px ${FONT_STACK}`;
      ctx.fillText(isMr ? 'नकाशा ↗' : 'Google Maps ↗', mapsBtnX + 26, linkBtnY + 20);
      stopCardLinks.push({ x: mapsBtnX, y: linkBtnY, w: 166, h: 30, url: s.mapsUrl });

      ctx.fillStyle = PALETTE.ink;
      ctx.font = `500 17px ${FONT_STACK}`;
      let fy = foodY + 56;
      for (const food of s.foodItems.slice(0, 2)) {
        fy += drawWrapped(ctx, `• ${food}`, M + 38, fy, CW - 80, 23, 2) + 4;
      }
      if (s.visitorTips[0] && fy < cy + cardH - 36) {
        ctx.fillStyle = PALETTE.muted;
        drawWrapped(ctx, `★ ${s.visitorTips[0]}`, M + 38, fy + 2, CW - 80, 22, 1);
      }

      cy += cardH + 34;
    });

    doc.addPage();
    doc.addImage(canvas.toDataURL('image/jpeg', 0.9), 'JPEG', 0, 0, 210, 297);
    for (const lnk of stopCardLinks) {
      addCanvasUrlLink(doc, lnk.x, lnk.y, lnk.w, lnk.h, lnk.url);
    }
  }

  // =========================================================================
  // CULTURE, BUDGET BREAKDOWN (PER PERSON & GROUP) & TRAVEL CHECKLIST PAGE
  // =========================================================================
  {
    const { canvas, ctx } = makePage();
    drawMagazineHeaderFooter(
      ctx,
      isMr ? 'संस्कृती, खर्च अंदाज, वाहतूक व प्रवास यादी' : 'BUDGET, TRANSIT & TRAVEL CHECKLIST',
      totalPages - 1,
      totalPages,
      isMr
    );

    let y = 128;
    const cultureItems = buildCultureHighlights(stops, isMr).slice(0, 2);
    const cw = (CW - 32) / 2;
    cultureItems.forEach((item, idx) => {
      const bx = M + idx * (cw + 32);
      ctx.fillStyle = PALETTE.card;
      roundedRectPath(ctx, bx, y, cw, 178, 16);
      ctx.fill();
      ctx.strokeStyle = PALETTE.border;
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.fillStyle = idx === 0 ? PALETTE.orange : PALETTE.teal;
      ctx.fillRect(bx + 22, y + 20, 52, 5);

      ctx.fillStyle = PALETTE.navy;
      ctx.font = `800 20px ${FONT_STACK}`;
      drawWrapped(ctx, item.title, bx + 22, y + 52, cw - 44, 24, 1);

      ctx.fillStyle = PALETTE.muted;
      ctx.font = `500 17px ${FONT_STACK}`;
      drawWrapped(ctx, item.body, bx + 22, y + 88, cw - 44, 23, 3);
    });

    y += 200;

    // Budget Breakdown Card (Per Person & Group)
    ctx.fillStyle = PALETTE.card;
    roundedRectPath(ctx, M, y, CW, 490, 20);
    ctx.fill();
    ctx.strokeStyle = PALETTE.border;
    ctx.stroke();

    ctx.fillStyle = PALETTE.navy;
    ctx.font = `800 25px ${FONT_STACK}`;
    ctx.fillText(
      isMr
        ? `सहल खर्च अंदाज (${travelers} प्रवासी)`
        : `BUDGET BREAKDOWN (${travelers} ${travelers === 1 ? 'TRAVELER' : 'TRAVELERS'})`,
      M + 28,
      y + 42
    );
    ctx.fillStyle = PALETTE.muted;
    ctx.font = `600 16px ${FONT_STACK}`;
    ctx.fillText(
      isMr
        ? 'सत्यापित प्रवेश शुल्क आणि अंदाजित दैनंदिन खर्च स्पष्टपणे वेगळे दर्शवले आहेत.'
        : 'Verified entry fees are separated from estimated transport, food, and stay costs.',
      M + 28,
      y + 70
    );

    const verifiedFees = data.estimatedCost || 0;
    const estTransit = data.travelMode === 'walking' ? 0 : data.travelMode === 'public_transit' ? 70 : 350;
    const estFood = stops.length * 180;
    const estStay = data.endDate && data.endDate !== data.startDate ? 1200 : 0;
    const estOther = 100;
    const estPerPerson = verifiedFees + estTransit + estFood + estStay + estOther;
    const estGroup = estPerPerson * travelers;

    const budgetRows = [
      {
        label: isMr ? 'प्रवेश शुल्क (सत्यापित)' : 'Entry Tickets (Verified from dataset)',
        val: `₹${verifiedFees} / person`,
      },
      {
        label: isMr ? 'स्थानिक वाहतूक (अंदाजे)' : 'Transport — Metro / PMPML / Cab (Estimated)',
        val: `~₹${estTransit} / person`,
      },
      {
        label: isMr ? 'खाद्यपदार्थ व पाणी (अंदाजे)' : 'Food & Refreshments (Estimated)',
        val: `~₹${estFood} / person`,
      },
      {
        label: isMr ? 'निवास (बहु-दिवसीय असल्यास)' : 'Accommodation (If multi-day stay)',
        val: estStay > 0 ? `~₹${estStay} / person` : isMr ? '₹० (एकदिवसीय सहल)' : '₹0 (Day trip)',
      },
      {
        label: isMr ? 'इतर किरकोळ खर्च (अंदाजे)' : 'Other Expenses / Parking / Misc (Estimated)',
        val: `~₹${estOther} / person`,
      },
      {
        label: isMr
          ? `एकूण अंदाजित खर्च (प्रति व्यक्ती / ${travelers} जण)`
          : `Total Estimated Budget (Per Person / Group × ${travelers})`,
        val: `~₹${estPerPerson}  |  Group: ~₹${estGroup}`,
      },
    ];

    let by = y + 96;
    budgetRows.forEach((br, idx) => {
      const isTotal = idx === budgetRows.length - 1;
      ctx.fillStyle = isTotal ? PALETTE.goldLight : PALETTE.cardSoft;
      roundedRectPath(ctx, M + 28, by, CW - 56, 54, 10);
      ctx.fill();

      ctx.fillStyle = PALETTE.ink;
      ctx.font = isTotal ? `800 18px ${FONT_STACK}` : `600 17px ${FONT_STACK}`;
      ctx.fillText(br.label, M + 44, by + 34);

      ctx.textAlign = 'right';
      ctx.fillStyle = idx === 0 ? PALETTE.teal : PALETTE.orange;
      ctx.font = `800 18px ${FONT_STACK}`;
      ctx.fillText(br.val, PW - M - 44, by + 34);
      ctx.textAlign = 'left';

      by += 62;
    });

    y += 512;

    // Travel Checklist & Safety (Left) + Official Transit Links (Right)
    const boxW = (CW - 28) / 2;
    const boxH = 380;

    // Left: Travel Checklist & Safety
    ctx.fillStyle = PALETTE.card;
    roundedRectPath(ctx, M, y, boxW, boxH, 18);
    ctx.fill();
    ctx.strokeStyle = PALETTE.border;
    ctx.stroke();

    ctx.fillStyle = PALETTE.orange;
    ctx.font = `800 20px ${FONT_STACK}`;
    ctx.fillText(isMr ? 'प्रवास चेकलिस्ट व सुरक्षितता' : 'TRAVEL CHECKLIST & SAFETY', M + 24, y + 40);

    ctx.fillStyle = PALETTE.ink;
    ctx.font = `500 16px ${FONT_STACK}`;
    const checklistItems = isMr
      ? [
          '• पाण्याची बाटली, सनस्क्रीन, टोपी व आरामदायी पादत्राणे सोबत ठेवा.',
          '• किल्ले/धबधबे येथे पावसाळी इशारे व वेळेचे नियम तपासा.',
          '• रोख रक्कम व UPI दोन्ही तयार ठेवा; नेटवर्क डोंगरावर कमजोर असू शकते.',
          '• तात्काळ मदत: ११२ (पोलीस) · १०८ (रुग्णवाहिका) · १९२६ (वन).',
        ]
      : [
          '• Carry drinking water, sun protection, and sturdy walking shoes.',
          '• Weather & Monsoon: Check fort/ghat advisories before departure.',
          '• Restrictions: No plastic/littering on forts; respect temple dress codes.',
          '• Emergency Helplines: 112 (Police) · 108 (Ambulance) · 1926 (Forest).',
        ];
    let cly = y + 78;
    for (const item of checklistItems) {
      cly += drawWrapped(ctx, item, M + 24, cly, boxW - 48, 22, 3) + 12;
    }

    // Right: Transportation & Clickable Official Portals
    const rx = M + boxW + 28;
    ctx.fillStyle = PALETTE.navy;
    roundedRectPath(ctx, rx, y, boxW, boxH, 18);
    ctx.fill();

    ctx.fillStyle = PALETTE.goldLight;
    ctx.font = `800 20px ${FONT_STACK}`;
    ctx.fillText(isMr ? 'वाहतूक व अधिकृत लिंक्स' : 'TRANSPORT & OFFICIAL LINKS', rx + 24, y + 40);

    ctx.fillStyle = '#E2E8F0';
    ctx.font = `500 16px ${FONT_STACK}`;
    const tLines = isMr
      ? [
          '• पुणे मेट्रो (पर्पल/अ‍ॅक्वा): सिव्हिल कोर्ट, कसबा, डेक्कन.',
          '• PMPML बस: ₹७० दैनिक पास (PMC+PCMC).',
        ]
      : [
          '• Pune Metro (Purple & Aqua): Civil Court, Kasba Peth, Deccan.',
          '• PMPML Buses: ₹70 daily PMC+PCMC commuter pass.',
        ];
    let ty = y + 78;
    for (const tl of tLines) {
      ty += drawWrapped(ctx, tl, rx + 24, ty, boxW - 48, 22, 2) + 10;
    }

    const portalBtns = [
      { label: 'Apli PMPML Official App ↗', url: 'https://play.google.com/store/apps/details?id=com.pmpml.aplapmpml' },
      { label: 'PMPML Official Website (pmpml.org) ↗', url: 'https://pmpml.org' },
      { label: 'Pune Metro Rail (punemetrorail.org) ↗', url: 'https://www.punemetrorail.org' },
    ];
    const portalLinks: Array<{ x: number; y: number; w: number; h: number; url: string }> = [];
    let pby = y + 196;
    for (const pb of portalBtns) {
      ctx.fillStyle = 'rgba(255, 255, 255, 0.12)';
      roundedRectPath(ctx, rx + 24, pby, boxW - 48, 44, 10);
      ctx.fill();
      ctx.fillStyle = '#5EEAD4';
      ctx.font = `700 15px ${FONT_STACK}`;
      ctx.fillText(pb.label, rx + 40, pby + 28);
      portalLinks.push({ x: rx + 24, y: pby, w: boxW - 48, h: 44, url: pb.url });
      pby += 54;
    }

    doc.addPage();
    doc.addImage(canvas.toDataURL('image/jpeg', 0.9), 'JPEG', 0, 0, 210, 297);
    for (const pl of portalLinks) {
      addCanvasUrlLink(doc, pl.x, pl.y, pl.w, pl.h, pl.url);
    }
  }
  } // end Travel Edition

  // =========================================================================
  // FINAL CLOSING PAGE (SUMMARY + QR CODE + CLOSING MESSAGE)
  // =========================================================================
  {
    const { canvas, ctx } = makePage();
    if (heroImg) {
      drawCoverImage(ctx, heroImg, 0, 0, PW, PH);
    } else {
      drawFallbackBackdrop(ctx, 0, 0, PW, PH, PALETTE.teal);
    }

    const scrim = ctx.createLinearGradient(0, 0, 0, PH);
    scrim.addColorStop(0, 'rgba(15, 23, 42, 0.86)');
    scrim.addColorStop(0.5, 'rgba(15, 23, 42, 0.90)');
    scrim.addColorStop(1, 'rgba(11, 19, 36, 0.98)');
    ctx.fillStyle = scrim;
    ctx.fillRect(0, 0, PW, PH);

    ctx.fillStyle = PALETTE.goldLight;
    ctx.font = `800 22px ${FONT_STACK}`;
    ctx.fillText(isMr ? 'तुमच्या पुणे सफरीचा सारांश' : 'YOUR PUNE JOURNEY SUMMARY', M, 180);

    ctx.fillStyle = '#FFFFFF';
    ctx.font = `800 54px ${FONT_STACK}`;
    drawWrapped(
      ctx,
      isMr ? 'प्रत्येक प्रवासाची एक गोष्ट असते.\nपुणे तुमचे बनवा.' : 'Every journey has a story. Make Pune yours.',
      M,
      275,
      CW,
      68,
      3
    );

    ctx.fillStyle = PALETTE.orange;
    ctx.fillRect(M, 450, 140, 8);

    // 3 Final Stat Cards
    const finalStats = [
      { k: isMr ? 'निवडलेली स्थळे' : 'DESTINATIONS EXPLORED', v: `${stops.length}` },
      {
        k: isMr ? 'एकूण अंतर' : 'TOTAL DISTANCE',
        v: data.totalDistanceKm ? `${data.totalDistanceKm} km` : '—',
      },
      {
        k: isMr ? 'सहल कालावधी' : 'TRIP DURATION',
        v: formatDuration(data.totalDurationMinutes, isMr),
      },
    ];
    const fw = (CW - 48) / 3;
    finalStats.forEach((fs, idx) => {
      const fx = M + idx * (fw + 24);
      const fy = 530;
      ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
      roundedRectPath(ctx, fx, fy, fw, 170, 20);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.18)';
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.fillStyle = PALETTE.goldLight;
      ctx.font = `700 17px ${FONT_STACK}`;
      ctx.fillText(fs.k, fx + 24, fy + 48);

      ctx.fillStyle = '#FFFFFF';
      ctx.font = `800 44px ${FONT_STACK}`;
      ctx.fillText(fs.v, fx + 24, fy + 125);
    });

    // QR Code Card
    const qrCardY = 820;
    ctx.fillStyle = PALETTE.ivory;
    roundedRectPath(ctx, M, qrCardY, CW, 300, 24);
    ctx.fill();

    if (qrImg) {
      ctx.drawImage(qrImg, M + 36, qrCardY + 35, 230, 230);
    }

    ctx.fillStyle = PALETTE.navy;
    ctx.font = `800 30px ${FONT_STACK}`;
    ctx.fillText(
      isMr ? 'पुन्हा सहल नियोजन करा किंवा शेअर करा' : 'PLAN, CUSTOMIZE OR SHARE ONLINE',
      M + 300,
      qrCardY + 92
    );
    ctx.fillStyle = PALETTE.muted;
    ctx.font = `500 22px ${FONT_STACK}`;
    drawWrapped(
      ctx,
      isMr
        ? 'थेट मार्ग बदलण्यासाठी, नवीन स्थळे जोडण्यासाठी किंवा मित्रांसोबत शेअर करण्यासाठी QR कोड स्कॅन करा.'
        : 'Scan this QR code to open the Explore Pune Trip Planner, customize stops, or share your itinerary.',
      M + 300,
      qrCardY + 144,
      CW - 336,
      32,
      3
    );
    ctx.fillStyle = PALETTE.teal;
    ctx.font = `800 22px ${FONT_STACK}`;
    ctx.fillText('https://explorepune-guide.vercel.app/planner', M + 300, qrCardY + 258);

    // Bottom Brand Signature
    ctx.fillStyle = '#94A3B8';
    ctx.font = `600 20px ${FONT_STACK}`;
    ctx.fillText(
      isMr
        ? 'एक्सप्लोर पुणे (Explore Pune)  •  पुणे जिल्हा पर्यटन उपक्रम'
        : 'EXPLORE PUNE  •  Discover. Explore. Experience.',
      M,
      PH - 84
    );

    doc.addPage();
    doc.addImage(canvas.toDataURL('image/jpeg', 0.9), 'JPEG', 0, 0, 210, 297);
    addCanvasUrlLink(
      doc,
      M + 290,
      qrCardY + 230,
      CW - 320,
      44,
      'https://explorepune-guide.vercel.app/planner'
    );
  }

  return doc;
}

// ============================================================================
// NODE / HEADLESS VECTOR MAGAZINE FALLBACK (FOR VITEST & SERVER RENDERING)
// ============================================================================
async function buildVectorMagazinePdf(
  data: ItineraryPdfData,
  stops: EnrichedStop[],
  lang: PdfLanguage,
  options?: PdfGenerationOptions
): Promise<jsPDF> {
  const isMr = lang === 'mr';
  const edition: PdfEdition = options?.edition === 'memory' ? 'memory' : 'travel';
  const travelers = Math.max(1, data.travelersCount || 1);
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const W = 210;
  const H = 297;
  const M = 14;
  const CW = W - M * 2;
  const qrDataUrl = await generateQrDataUrl('https://explorepune-guide.vercel.app/planner');

  const stopPages = Math.ceil(stops.length / 2);
  const totalPages = edition === 'memory' ? 2 + Math.max(1, stopPages) : 4 + Math.max(0, stopPages);

  const drawHdrFtr = (section: string, pageNum: number) => {
    doc.setFillColor(250, 248, 244);
    doc.rect(0, 0, W, H, 'F');
    doc.setFillColor(15, 23, 42);
    doc.rect(0, 0, W, 16, 'F');
    doc.setFillColor(234, 88, 12);
    doc.rect(0, 16, W, 1.2, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.text(`EXPLORE PUNE  |  ${section}`, M, 10.5);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.text(`Page ${pageNum} of ${totalPages}`, W - M, 10.5, { align: 'right' });

    doc.setDrawColor(226, 221, 211);
    doc.line(M, H - 14, W - M, H - 14);
    doc.setTextColor(71, 85, 105);
    doc.setFontSize(8);
    doc.text('Helplines: 112 (Police) • 108 (Ambulance) • 1926 (Forest)  |  explorepune-guide.vercel.app', M, H - 8.5);
  };

  // Page 1: Cover
  doc.setFillColor(15, 23, 42);
  doc.rect(0, 0, W, H, 'F');
  doc.setFillColor(234, 88, 12);
  doc.rect(M, 130, 24, 2, 'F');
  doc.setTextColor(254, 243, 199);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.text('EXPLORE PUNE  •  MY PUNE JOURNEY', M, 142);
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(22);
  const cTitle = isMr ? data.planTitleMr || data.planTitle : data.planTitle || 'My Pune Journey';
  doc.text(doc.splitTextToSize(cTitle, CW), M, 156);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(11);
  doc.setTextColor(203, 213, 225);
  doc.text(edition === 'memory' ? 'Memory Edition • Personalized Keepsake' : 'Travel Edition • Discover. Explore. Experience.', M, 174);
  doc.text(`${stops.length} Stops  •  ${travelers} ${travelers === 1 ? 'Traveler' : 'Travelers'}  •  ${formatDuration(data.totalDurationMinutes, false)}  •  ${data.totalDistanceKm || 0} km`, M, 186);

  if (edition === 'memory') {
    const memPages = Math.max(1, stopPages);
    for (let pIdx = 0; pIdx < memPages; pIdx++) {
      doc.addPage();
      drawHdrFtr('TRAVEL MEMORIES & PHOTO STORIES', 2 + pIdx);
      let cy = 28;
      for (const s of stops.slice(pIdx * 2, pIdx * 2 + 2)) {
        doc.setFillColor(255, 255, 255);
        doc.roundedRect(M, cy, CW, 114, 3, 3, 'F');
        doc.setTextColor(15, 118, 110);
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(12);
        doc.text(`${s.index}. ${s.name}`, M + 5, cy + 12);
        doc.setFontSize(8.5);
        doc.text('Explore Guide >', W - M - 34, cy + 12);
        doc.link(W - M - 36, cy + 6, 32, 9, { url: s.guideUrl });
        doc.setTextColor(30, 41, 59);
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(9);
        doc.text(doc.splitTextToSize(s.storyText, CW - 10).slice(0, 4), M + 5, cy + 22);
        doc.setTextColor(180, 83, 9);
        doc.setFont('helvetica', 'bold');
        doc.text('Memories & Personal Notes:', M + 5, cy + 64);
        doc.setDrawColor(226, 221, 211);
        doc.line(M + 5, cy + 78, W - M - 5, cy + 78);
        doc.line(M + 5, cy + 92, W - M - 5, cy + 92);
        cy += 122;
      }
    }
  } else {
  // Page 2: Overview + Route Map Link + Timeline
  doc.addPage();
  drawHdrFtr('TRIP OVERVIEW & ROUTE TIMELINE', 2);
  let y = 28;
  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.text(`Start: ${data.startLocationName}  |  Mode: ${formatModeLabel(data.travelMode, false)}`, M, y);
  doc.setTextColor(15, 118, 110);
  doc.setFontSize(9);
  doc.text('Open Route in Google Maps >', W - M - 48, y);
  doc.link(W - M - 50, y - 5, 48, 8, { url: buildGoogleMapsRouteUrl(stops) });
  y += 10;
  stops.slice(0, 10).forEach((s) => {
    doc.setFillColor(255, 255, 255);
    doc.roundedRect(M, y, CW, 16, 2, 2, 'F');
    doc.setTextColor(234, 88, 12);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.text(`${s.index}. ${s.arrivalTime || ''} ${s.name}`, M + 4, y + 7);
    doc.setTextColor(71, 85, 105);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.text(`${s.categoryLabel} • ${s.feeText} • ${s.transitText}`, M + 4, y + 13);
    y += 19;
  });

  // Pages 3..N: Destination Profiles
  for (let pIdx = 0; pIdx < stopPages; pIdx++) {
    doc.addPage();
    drawHdrFtr('DESTINATION PROFILES & LOCAL FOOD', 3 + pIdx);
    let cy = 28;
    for (const s of stops.slice(pIdx * 2, pIdx * 2 + 2)) {
      doc.setFillColor(255, 255, 255);
      doc.roundedRect(M, cy, CW, 114, 3, 3, 'F');
      doc.setTextColor(15, 118, 110);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(12);
      doc.text(`STOP #${s.index}: ${s.name}`, M + 5, cy + 10);
      doc.setTextColor(30, 41, 59);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9);
      doc.text(doc.splitTextToSize(s.storyText, CW - 10).slice(0, 4), M + 5, cy + 18);
      doc.setFont('helvetica', 'bold');
      doc.text(`Hours: ${s.hoursText} | Fee: ${s.feeText}`, M + 5, cy + 50);
      doc.setTextColor(15, 118, 110);
      doc.text('Guide Page >', M + 5, cy + 104);
      doc.link(M + 4, cy + 98, 28, 9, { url: s.guideUrl });
      doc.text('Google Maps >', M + 42, cy + 104);
      doc.link(M + 41, cy + 98, 30, 9, { url: s.mapsUrl });
      doc.setTextColor(30, 41, 59);
      doc.text('Famous Nearby Food:', M + 5, cy + 62);
      doc.setFont('helvetica', 'normal');
      const foodTxt = s.foodItems.slice(0, 2).join(' • ') || 'Authentic Puneri snacks nearby';
      doc.text(doc.splitTextToSize(foodTxt, CW - 10).slice(0, 3), M + 5, cy + 69);
      cy += 122;
    }
  }

  // Culture, Budget & Checklist Page
  doc.addPage();
  drawHdrFtr('BUDGET, TRANSIT & TRAVEL CHECKLIST', totalPages - 1);
  let cuy = 30;
  for (const item of buildCultureHighlights(stops, false).slice(0, 2)) {
    doc.setTextColor(15, 23, 42);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.text(item.title, M, cuy);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.text(doc.splitTextToSize(item.body, CW), M, cuy + 6);
    cuy += 24;
  }
  const verifiedFees = data.estimatedCost || 0;
  const estTransit = data.travelMode === 'walking' ? 0 : data.travelMode === 'public_transit' ? 70 : 350;
  const estFood = stops.length * 180;
  const estPerPerson = verifiedFees + estTransit + estFood + 100;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text(`Verified Entry Fees: Rs. ${verifiedFees}  |  Est. Group (${travelers}): ~Rs. ${estPerPerson * travelers}`, M, cuy + 8);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.text('Checklist: Water bottle, walking shoes, weather/monsoon check, 112/108/1926 helplines.', M, cuy + 20);
  doc.setTextColor(15, 118, 110);
  doc.text('Apli PMPML App >', M, cuy + 32);
  doc.link(M, cuy + 27, 42, 8, { url: 'https://play.google.com/store/apps/details?id=com.pmpml.aplapmpml' });
  } // end vector Travel Edition

  // Closing Page
  doc.addPage();
  doc.setFillColor(15, 23, 42);
  doc.rect(0, 0, W, H, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(20);
  doc.text('Every journey has a story. Make Pune yours.', M, 70);
  doc.setFontSize(11);
  doc.setTextColor(203, 213, 225);
  doc.text(`${stops.length} Destinations  •  ${data.totalDistanceKm || 0} km  •  https://explorepune-guide.vercel.app/planner`, M, 86);
  doc.link(M, 80, CW, 10, { url: 'https://explorepune-guide.vercel.app/planner' });
  if (qrDataUrl) {
    doc.addImage(qrDataUrl, 'PNG', M, 105, 42, 42);
  }

  return doc;
}

/**
 * Generates a Travel-Magazine A4 PDF in English ('en') or Marathi ('mr').
 */
export async function generateCleanItineraryPdf(
  data: ItineraryPdfData,
  lang: PdfLanguage,
  options?: PdfGenerationOptions
): Promise<jsPDF> {
  const stops = enrichStops(data, lang);
  if (typeof document !== 'undefined') {
    return buildMagazineCanvasPdf(data, stops, lang, options);
  }
  return buildVectorMagazinePdf(data, stops, lang, options);
}

/**
 * Triggers a clean browser download for the requested language ('en' or 'mr').
 */
export async function downloadCleanItineraryPdf(
  data: ItineraryPdfData,
  lang: PdfLanguage,
  options?: PdfGenerationOptions
): Promise<void> {
  const doc = await generateCleanItineraryPdf(data, lang, options);
  const baseSlug = (data.planTitle || 'pune-itinerary')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '')
    .slice(0, 40);
  const filename = `explore-pune-${baseSlug || 'itinerary'}-${lang}.pdf`;
  doc.save(filename);
}
