# Explore Pune — Technical SEO, GEO & AI Search Discovery Audit Report

**Website:** https://explorepune-guide.vercel.app/  
**Audit Date:** 2026-12-26  
**Catalog Baseline:** 193 destinations (`data/pune_places_220.json`)

---

## 1. Existing Infrastructure Audited & Verified
- **`/robots.txt`** (`app/robots.ts`): Allows public routes, `/places/`, `/images/`, `/_next/static/`, `/_next/image`, `/sitemap.xml`, `/llms.txt`; disallows `/api/`, `/admin/`, `/account/`, `/login/`, `/signup/`, `/auth/`, `/journey/`, `/blogs/new/`.
- **`/sitemap.xml`** (`app/sitemap.ts`): Dynamically generated from `ALL_STRUCTURED_PLACES`, `getCachedPlacesData()`, category routes, and static public routes; excludes private/auth/redirect URLs.
- **`/llms.txt`** (`public/llms.txt`): Concise Markdown knowledge directory for LLMs & AI search engines.
- **`/manifest.webmanifest` & `/site.webmanifest`** (`app/manifest.ts` + `next.config.ts` rewrite): Valid PWA manifest with dynamic destination count.
- **Structured Data (`application/ld+json`):**
  - Global (`components/SiteJsonLd.tsx`): `Organization` / `TouristInformationCenter`, `WebSite` (with `SearchAction`), `TouristDestination`, `ItemList`, and `FAQPage` (matching visible FAQs).
  - Place Pages (`app/places/[slug]/page.tsx`): Dynamic per-destination `title`, `description`, `alternates.canonical`, Open Graph tags, `TouristAttraction` / `Place`, `BreadcrumbList`, and `ImageObject` metadata.

---

## 2. Technical Fixes Applied During This Audit
1. **Stale `192` Count Removed from `public/llms.txt` & `app/manifest.ts`:** Updated to dynamic/current **193** cataloged destinations (`14` talukas) and added `/calendar` (Monsoon & Ghat Safety Calendar).
2. **`/planner/vote/` Disallowed in `app/robots.ts`:** Prevented search engines from crawling private friend-voting poll tokens (`/planner/vote/[token]`), while allowing `/calendar` and `/site.webmanifest`.
3. **`/site.webmanifest` Support (`next.config.ts`):** Added rewrite from `/site.webmanifest` to `/manifest.webmanifest` so both standard manifest URLs resolve `200 OK`.
4. **Redirect Hygiene (`next.config.ts`):** Verified permanent 308/301 redirects for duplicate/variant slugs (`/places/arai-hill`, `/places/arai-tekdi` -> `/places/vetal-tekdi`, `/places/warasgaon-dam` -> `/places/varasgaon-dam`) are excluded from canonical sitemap entries.

---

## 3. Destination SEO Coverage (193 Places)
- **Unique Titles & Meta Descriptions:** Dynamically generated from each place's name, category, location, and verified description in `app/places/[slug]/page.tsx`.
- **Verification Honesty:** 139 places are source-verified (`verified`); 54 places without specific non-homepage URLs are honestly labeled `Needs review` (`community` tier) without fabricating ratings, reviews, or unverified fees.
- **Image SEO:** `next/image` serves `AVIF`/`WebP`, `loading="lazy"` below the fold, `priority` on hero LCP images, descriptive `alt` text, and `1-year` immutable caching.

---

## 4. Multilingual & Hreflang Status (Honest Assessment)
- Explore Pune currently supports **English (`en`)** and **Marathi (`mr`)** via client-side language state (`LanguageContext`) on unified canonical URLs rather than separate `/mr/...` or `/hi/...` URL paths.
- Per Google Search guidelines, `hreflang` annotations are **not** emitted for non-existent translated URLs; adding `hreflang` is recommended only if/when dedicated `/mr/` and `/hi/` URL routes are built.
