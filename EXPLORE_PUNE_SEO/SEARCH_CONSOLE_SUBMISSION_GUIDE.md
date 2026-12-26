# Google Search Console & Bing Webmaster Submission Guide

**Canonical Property:** `https://explorepune-guide.vercel.app/`

1. **Verify Ownership:** Both HTML verification routes (`/google9bda85abb7a0ba4d.html` and `/googleec52a74fd3fa44b1.html`) are deployed as static routes.
2. **Submit Primary Sitemap:**
   - Open Google Search Console -> **Sitemaps** -> Enter `https://explorepune-guide.vercel.app/sitemap.xml` -> **Submit**.
   - Repeat in Bing Webmaster Tools.
3. **Validate Robots & Manifest:**
   - Confirm `https://explorepune-guide.vercel.app/robots.txt` returns `200 OK` and allows `/`, `/destinations`, `/places/`, `/calendar`, `/experience`, `/planner`, while blocking `/api/`, `/admin/`, `/account/`, `/login/`, `/planner/vote/`.
   - Confirm `https://explorepune-guide.vercel.app/manifest.webmanifest` and `https://explorepune-guide.vercel.app/site.webmanifest` both return `200 OK`.
4. **URL Inspection & Rich Results:**
   - Inspect `/`, `/destinations`, `/calendar`, `/places/sinhagad-fort`, and `/places/shaniwar-wada` in Google Search Console -> **Test Live URL** and **Rich Results Test** (`TouristAttraction`, `BreadcrumbList`, `FAQPage`, `WebSite`).
5. **IndexNow Instant Indexing:**
   - Use the existing `/api/v1/indexnow` endpoint after major content releases to notify Bing and IndexNow partners.
