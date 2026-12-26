import type { Metadata } from 'next';
import Script from 'next/script';
import { Plus_Jakarta_Sans, Yatra_One, Rozha_One } from 'next/font/google';
import './globals.css';

const plusJakarta = Plus_Jakarta_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700', '800'],
  display: 'swap',
  variable: '--font-sans',
});

const yatraOne = Yatra_One({
  subsets: ['devanagari', 'latin'],
  weight: '400',
  display: 'swap',
  variable: '--font-deva',
});

const rozhaOne = Rozha_One({
  subsets: ['devanagari', 'latin'],
  weight: '400',
  display: 'swap',
  variable: '--font-serif',
});
import AppHeader from '@/components/AppHeader';
import AppFooter from '@/components/AppFooter';
import { ThemeProvider } from '@/lib/ThemeContext';
import { LanguageProvider } from '@/lib/LanguageContext';
import { TravelPhotoTransitionProvider } from '@/components/TravelPhotoTransition';
import PageTransition from '@/components/PageTransition';
import ClientInteractiveOverlays from '@/components/ClientInteractiveOverlays';
import SiteJsonLd from '@/components/SiteJsonLd';
import { getPlaceCatalogStats } from '@/lib/serverPlaces';

const { totalPublished: TOTAL_PLACES } = getPlaceCatalogStats();

export const metadata: Metadata = {
  metadataBase: new URL('https://explorepune-guide.vercel.app'),
  title: { default: 'Explore Pune — Top Places to Visit, Historic Forts & Travel Guide', template: '%s | Explore Pune' },
  description: `Explore ${TOTAL_PLACES} Pune destinations with visiting hours, ticket entry fees, Sahyadri trekking trails, Pune Metro & PMPML bus routes, local cuisine guides, and custom trip planning.`,
  keywords: [
    'explore pune',
    'pune tourism',
    'places to visit in pune',
    'pune tourist places',
    'things to do in pune',
    'best places in pune',
    'one day trip near pune',
    'weekend getaways near pune',
    'pune sightseeing',
    'pune travel guide',
    'historical places in Pune',
    'Sinhagad Fort trek',
    'Shaniwar Wada timings and ticket fee',
    'Pune itinerary planner',
    'Pune Metro & PMPML routes',
    '3D Pune district map',
    'पुणे पर्यटन',
  ],
  authors: [
    { name: 'Suraj Dhok', url: 'https://explorepune-guide.vercel.app/about' },
    { name: 'Sahil Jadhav' },
    { name: 'Ishan Kakade' },
  ],
  creator: 'Suraj Dhok',
  publisher: 'Explore Pune Heritage Initiative',
  category: 'travel',
  other: {
    'geo.region': 'IN-MH',
    'geo.placename': 'Pune, Maharashtra, India',
    'geo.position': '18.5204;73.8567',
    'ICBM': '18.5204, 73.8567',
    'DC.title': 'Explore Pune — Top Places to Visit & Historic Heritage Guide',
    'DC.coverage': 'Pune, Maharashtra, India',
    'DC.language': 'en-IN, mr-IN',
    'apple-mobile-web-app-title': 'Explore Pune',
  },
  alternates: {
    canonical: '/',
    languages: {
      'en-IN': '/',
      'mr-IN': '/',
      'x-default': '/',
    },
  },
  openGraph: {
    type: 'website',
    locale: 'en_IN',
    url: 'https://explorepune-guide.vercel.app',
    siteName: 'Explore Pune',
    title: 'Explore Pune — Top Places to Visit, Historic Forts & Travel Guide',
    description: `Explore ${TOTAL_PLACES} Pune destinations with visiting hours, ticket entry fees, Sahyadri trekking trails, Pune Metro & PMPML bus routes, local cuisine guides, and custom trip planning.`,
    images: [
      {
        url: '/images/pune-map-hero.jpg',
        width: 1200,
        height: 630,
        alt: 'Explore Pune - Top Places to Visit, Forts & Travel Guide',
      },
      {
        url: '/assets/explore-pune-logo.png',
        width: 1024,
        height: 1024,
        alt: 'Explore Pune Official Insignia Logo',
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Explore Pune — Top Places to Visit, Historic Forts & Travel Guide',
    description: `Explore ${TOTAL_PLACES} Pune destinations with visiting hours, ticket entry fees, Sahyadri trekking trails, Pune Metro & PMPML bus routes, local cuisine guides, and custom trip planning.`,
    images: ['/images/pune-map-hero.jpg', '/assets/explore-pune-logo.png'],
  },
  icons: {
    icon: [
      { url: '/favicon.ico', sizes: 'any' },
      { url: '/favicon.svg', type: 'image/svg+xml' },
      { url: '/favicon-32x32.png', sizes: '32x32', type: 'image/png' },
      { url: '/favicon-16x16.png', sizes: '16x16', type: 'image/png' },
      { url: '/favicon-48x48.png', sizes: '48x48', type: 'image/png' },
      { url: '/favicon-96x96.png', sizes: '96x96', type: 'image/png' },
      { url: '/favicon-192x192.png', sizes: '192x192', type: 'image/png' },
      { url: '/assets/explore-pune-logo.png', sizes: '512x512', type: 'image/png' },
    ],
    shortcut: '/favicon.ico',
    apple: [
      { url: '/apple-touch-icon.png', sizes: '180x180', type: 'image/png' },
      { url: '/apple-icon.png', sizes: '180x180', type: 'image/png' },
      { url: '/assets/explore-pune-logo.png', sizes: '512x512', type: 'image/png' },
    ],
  },
  manifest: '/manifest.webmanifest',
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      'max-video-preview': -1,
      'max-image-preview': 'large',
      'max-snippet': -1,
    },
  },
  verification: {
    google: ['googleec52a74fd3fa44b1', 'google9bda85abb7a0ba4d'],
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="en"
      className={`${plusJakarta.variable} ${yatraOne.variable} ${rozhaOne.variable}`}
      suppressHydrationWarning
    >
      <head>
        {/* Google Search Official Favicon & Logo Links (Google Search Central Guidelines) */}
        <link rel="icon" type="image/svg+xml" href="/favicon.svg" />
        <link rel="icon" href="/favicon.ico" sizes="any" />
        <link rel="icon" type="image/png" sizes="32x32" href="/favicon-32x32.png" />
        <link rel="icon" type="image/png" sizes="16x16" href="/favicon-16x16.png" />
        <link rel="icon" type="image/png" sizes="48x48" href="/favicon-48x48.png" />
        <link rel="icon" type="image/png" sizes="96x96" href="/favicon-96x96.png" />
        <link rel="icon" type="image/png" sizes="192x192" href="/favicon-192x192.png" />
        <link rel="icon" type="image/png" sizes="512x512" href="/assets/explore-pune-logo.png" />
        <link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png" />

        {/* GeoJSON Spatial Data Discovery for GIS Bots, Map Engines & AI */}
        <link
          rel="alternate"
          type="application/geo+json"
          href="/geo/pune-destinations.geojson"
          title="Explore Pune — Verified Heritage Destinations GeoJSON Dataset"
        />

        {/* Preconnect & DNS prefetch for critical origins */}
        <link rel="preconnect" href="https://www.googletagmanager.com" crossOrigin="" />
        <link rel="dns-prefetch" href="https://www.googletagmanager.com" />
        <link rel="dns-prefetch" href="https://tile.openstreetmap.org" />
        <link rel="dns-prefetch" href="https://commons.wikimedia.org" />
        <link rel="dns-prefetch" href="https://upload.wikimedia.org" />
        <link rel="dns-prefetch" href="https://firebasestorage.googleapis.com" />

        {/* Google Consent Mode v2 & Google Tag Manager (Container: GTM-WNTH6S92) */}
        <Script
          id="gtm-consent-init"
          strategy="beforeInteractive"
          dangerouslySetInnerHTML={{
            __html: `
              window.dataLayer = window.dataLayer || [];
              function gtag(){dataLayer.push(arguments);}
              (function(){
                var a = 'denied';
                try {
                  var c = localStorage.getItem('explore_pune_consent');
                  if (c) {
                    var p = JSON.parse(c);
                    if (p && p.analytics) a = 'granted';
                  }
                } catch(e) {}
                gtag('consent', 'default', {
                  'analytics_storage': a,
                  'ad_storage': 'denied',
                  'ad_user_data': 'denied',
                  'ad_personalization': 'denied',
                  'functionality_storage': 'granted',
                  'personalization_storage': a
                });
              })();
              gtag('js', new Date());
            `,
          }}
        />
        <Script
          id="google-tag-manager"
          strategy="lazyOnload"
          src="https://www.googletagmanager.com/gtm.js?id=GTM-WNTH6S92"
        />

        {/* Google Search Console Site Verification */}
        <meta name="google-site-verification" content="googleec52a74fd3fa44b1" />
        <meta name="google-site-verification" content="google9bda85abb7a0ba4d" />

        {/* Color Scheme Metadata & Zero-FOUC Theme Script (Modern Web Guidance) */}
        <meta name="color-scheme" content="light dark" />
        <script
          dangerouslySetInnerHTML={{
            __html: `(function(){try{var t=localStorage.getItem('punetrail_theme')||localStorage.getItem('theme');if(t==='dark'){document.documentElement.classList.add('dark');document.documentElement.setAttribute('data-theme','dark');var m=document.querySelector('meta[name="color-scheme"]');if(m)m.content='dark';}else{document.documentElement.classList.remove('dark');document.documentElement.setAttribute('data-theme','light');var m=document.querySelector('meta[name="color-scheme"]');if(m)m.content='light';}}catch(e){}})();`,
          }}
        />

      </head>
      <body>
        {/* Google Tag Manager (noscript fallback) */}
        <noscript>
          <iframe
            src="https://www.googletagmanager.com/ns.html?id=GTM-WNTH6S92"
            height="0"
            width="0"
            style={{ display: 'none', visibility: 'hidden' }}
          />
        </noscript>
        <ThemeProvider>
          <LanguageProvider>
            <TravelPhotoTransitionProvider>
              <SiteJsonLd />
              <AppHeader />
              <PageTransition>{children}</PageTransition>
              <AppFooter />
              <ClientInteractiveOverlays />
            </TravelPhotoTransitionProvider>
          </LanguageProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
