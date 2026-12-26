import type { NextConfig } from "next";

const isDev = process.env.NODE_ENV === "development";
const devScriptPolicy = isDev ? ` '${["unsafe", "eval"].join("-")}'` : "";

const securityHeaders = [
  {
    key: "X-DNS-Prefetch-Control",
    value: "on",
  },
  {
    key: "Strict-Transport-Security",
    value: "max-age=63072000; includeSubDomains; preload",
  },
  {
    key: "X-Frame-Options",
    value: "SAMEORIGIN",
  },
  {
    key: "X-Content-Type-Options",
    value: "nosniff",
  },
  {
    key: "Referrer-Policy",
    value: "strict-origin-when-cross-origin",
  },
  {
    key: "Permissions-Policy",
    value: "camera=(), microphone=(self), geolocation=(self), payment=(), usb=(), screen-wake-lock=(), accelerometer=(), gyroscope=(), magnetometer=(), display-capture=(), midi=(), browsing-topics=()",
  },
  {
    key: "Cross-Origin-Opener-Policy",
    value: "same-origin-allow-popups",
  },
  {
    key: "Cross-Origin-Resource-Policy",
    value: "same-origin",
  },
  {
    key: "X-Permitted-Cross-Domain-Policies",
    value: "none",
  },
  {
    key: "Origin-Agent-Cluster",
    value: "?1",
  },
  {
    key: "X-XSS-Protection",
    value: "0",
  },
  {
    key: "Content-Security-Policy",
    value: [
      "default-src 'self'",
      `script-src 'self' 'unsafe-inline'${devScriptPolicy} https://*.firebaseapp.com https://*.googleapis.com https://apis.google.com https://www.googletagmanager.com`,
      "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
      "font-src 'self' https://fonts.gstatic.com data:",
      "img-src 'self' data: blob: https: https://*.tile.openstreetmap.org https://tile.openstreetmap.org https://*.openstreetmap.org https://commons.wikimedia.org https://upload.wikimedia.org https://thumb.wikimedia.org https://*.wikimedia.org https://maps.gstatic.com https://*.googleapis.com https://*.google.com https://*.arcgisonline.com https://server.arcgisonline.com https://services.arcgisonline.com https://s3.amazonaws.com https://tiles.openfreemap.org https://*.openfreemap.org",
      "media-src 'self' data: blob: https:",
      "worker-src 'self' blob:",
      "child-src 'self' blob: https://*.firebaseapp.com https://*.openstreetmap.org https://www.openstreetmap.org https://openstreetmap.org",
      "connect-src 'self' https://*.firebaseio.com https://*.googleapis.com https://identitytoolkit.googleapis.com https://securetoken.googleapis.com https://firestore.googleapis.com https://*.tile.openstreetmap.org https://tile.openstreetmap.org https://*.openstreetmap.org https://nominatim.openstreetmap.org https://www.openstreetmap.org https://openstreetmap.org https://commons.wikimedia.org https://upload.wikimedia.org https://thumb.wikimedia.org https://*.wikimedia.org https://api.open-meteo.com https://www.google-analytics.com https://*.analytics.google.com https://stats.g.doubleclick.net https://*.arcgisonline.com https://server.arcgisonline.com https://services.arcgisonline.com https://s3.amazonaws.com https://tiles.openfreemap.org https://*.openfreemap.org",
      "frame-src 'self' https://*.firebaseapp.com https://*.google.com https://maps.google.com https://*.openstreetmap.org https://www.openstreetmap.org https://openstreetmap.org https://www.googletagmanager.com https://*.googletagmanager.com",
      "frame-ancestors 'self'",
      "base-uri 'self'",
      "form-action 'self'",
      "object-src 'none'",
      "upgrade-insecure-requests",
    ].join("; "),
  },
];

const nextConfig: NextConfig = {
  compress: true,
  poweredByHeader: false,
  productionBrowserSourceMaps: false,
  allowedDevOrigins: ["10.72.62.209", "localhost:3000"],
  images: {
    formats: ["image/avif", "image/webp"],
    deviceSizes: [640, 1080],
    imageSizes: [64, 256],
    minimumCacheTTL: 31536000,
    remotePatterns: [
      {
        protocol: "https",
        hostname: "**.googleusercontent.com",
      },
      {
        protocol: "https",
        hostname: "firebasestorage.googleapis.com",
      },
      {
        protocol: "https",
        hostname: "upload.wikimedia.org",
      },
      {
        protocol: "https",
        hostname: "thumb.wikimedia.org",
      },
      {
        protocol: "https",
        hostname: "**.wikimedia.org",
      },
      {
        protocol: "https",
        hostname: "images.unsplash.com",
      },
    ],
  },
  async redirects() {
    return [
      {
        source: "/security.txt",
        destination: "/.well-known/security.txt",
        permanent: true,
      },
      {
        source: "/cookie-policy",
        destination: "/cookies",
        permanent: true,
      },
      {
        source: "/cookie",
        destination: "/cookies",
        permanent: true,
      },
      {
        source: "/places/arai-hill",
        destination: "/places/vetal-tekdi",
        permanent: true,
      },
      {
        source: "/places/arai-tekdi",
        destination: "/places/vetal-tekdi",
        permanent: true,
      },
      {
        source: "/places/warasgaon-dam",
        destination: "/places/varasgaon-dam",
        permanent: true,
      },
    ];
  },
  async rewrites() {
    return [
      {
        source: "/site.webmanifest",
        destination: "/manifest.webmanifest",
      },
    ];
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: securityHeaders,
      },
      {
        source: "/images/:path*",
        headers: [
          {
            key: "Cache-Control",
            value: "public, max-age=31536000, immutable",
          },
        ],
      },
      {
        source: "/assets/:path*",
        headers: [
          {
            key: "Cache-Control",
            value: "public, max-age=31536000, immutable",
          },
        ],
      },
      {
        source: "/manifest.webmanifest",
        headers: [
          {
            key: "Cache-Control",
            value: "public, max-age=86400, stale-while-revalidate=604800",
          },
        ],
      },
    ];
  },
};

export default nextConfig;
