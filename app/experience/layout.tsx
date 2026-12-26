import type { Metadata } from 'next';
import { getPlaceCatalogStats } from '@/lib/serverPlaces';

const baseUrl = process.env.NEXT_PUBLIC_SITE_URL || 'https://explorepune-guide.vercel.app';
const { totalPublished } = getPlaceCatalogStats();

export const metadata: Metadata = {
  title: '3D & Satellite Live Map — Pune District Explorer',
  description:
    `Explore Pune district in interactive 3D terrain or Satellite Live Map. Browse all 14 talukas, Sahyadri forts, rivers, heritage monuments, and ${totalPublished} verified destinations.`,
  alternates: {
    canonical: '/experience',
  },
  openGraph: {
    title: '3D & Satellite Live Map — Pune District | Explore Pune',
    description:
      'Interactive 3D terrain and satellite live map of Pune district with taluka boundaries, Sahyadri ridges, and destination details.',
    url: `${baseUrl}/experience`,
    type: 'website',
    images: [
      {
        url: `${baseUrl}/images/pune-map-hero.jpg`,
        width: 1200,
        height: 630,
        alt: 'Pune District 3D and Satellite Live Map on Explore Pune',
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title: '3D & Satellite Live Map — Pune District | Explore Pune',
    description:
      `Explore Pune district talukas, Sahyadri forts, and ${totalPublished} destinations in 3D and Satellite Live Map.`,
    images: [`${baseUrl}/images/pune-map-hero.jpg`],
  },
};

export default function ExperienceLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <>{children}</>;
}
