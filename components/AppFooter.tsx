'use client';

import Link from 'next/link';
import Image from 'next/image';
import { Cookie, Share2 } from 'lucide-react';
import BrandLogo from '@/components/BrandLogo';
import { useLanguage } from '@/lib/LanguageContext';
import { openCookiePreferencesModal } from '@/lib/cookies';
import { isFeatureEnabled } from '@/lib/featureFlags';

export default function AppFooter() {
  const { t, isMr } = useLanguage();

  return (
    <footer className="site-footer footer-deferred">
      <div className="wrap">
        <div style={{ maxWidth: 540 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 10 }}>
            <BrandLogo
              size={48}
              alt="Explore Pune Logo"
              withBadge
            />
            <div style={{ display: 'flex', flexDirection: 'column', justifyContent: 'center' }}>
              <strong style={{ fontSize: 17, color: 'var(--ink)', fontWeight: 850, letterSpacing: '-0.02em' }}>
                Explore<span style={{ color: 'var(--primary)' }}> Pune</span>
              </strong>
              <span style={{ fontSize: 11, color: 'var(--clay)', fontWeight: 700, letterSpacing: '0.06em', textTransform: 'uppercase' }}>
                {isMr ? 'पुण्यनगरी • सह्याद्री' : 'Heritage & Trails'}
              </span>
            </div>
          </div>
          <p style={{ margin: 0, fontSize: 14, color: 'var(--muted)', lineHeight: 1.5 }}>
            {isMr
              ? 'पुणे आणि सह्याद्री परिसरातील ऐतिहासिक व प्रेक्षणीय स्थळांचे परिपूर्ण डिजिटल मार्गदर्शक.'
              : 'The definitive local guide to historic forts, Peshwa wadas, ancient temples, and Sahyadri trails across Pune.'}
          </p>
          <p style={{ margin: '8px 0 0', fontSize: 13, color: 'var(--ink-secondary)', fontWeight: 500 }}>
            {isMr ? (
              <>
                <strong style={{ color: 'var(--ink)', fontFamily: 'var(--deva)' }}>सुरज ढोक</strong>,{' '}
                <strong style={{ color: 'var(--ink)', fontFamily: 'var(--deva)' }}>साहिल जाधव</strong> आणि{' '}
                <strong style={{ color: 'var(--ink)', fontFamily: 'var(--deva)' }}>ईशान काकडे</strong> यांनी पुणेकरांसाठी व पर्यटकांसाठी प्रेमाने साकारले ❤️
              </>
            ) : (
              <>
                Crafted with ❤️ by <strong style={{ color: 'var(--ink)' }}>Suraj Dhok</strong>,{' '}
                <strong style={{ color: 'var(--ink)' }}>Sahil Jadhav</strong> &{' '}
                <strong style={{ color: 'var(--ink)' }}>Ishan Kakade</strong> for Pune Explorers.
              </>
            )}
          </p>
          <p style={{ margin: '4px 0 0', fontSize: 12, color: 'var(--muted)' }}>
            Maps powered by <strong style={{ color: 'var(--ink)' }}>Google Maps</strong> & Pune Transit Network.
          </p>
        </div>

        <div style={{ display: 'flex', gap: 20, fontSize: 14, alignItems: 'center', flexWrap: 'wrap' }}>
          <Link href="/">{t('nav.explore')}</Link>
          <Link href="/pune-tourism">{isMr ? 'पुणे पर्यटन' : 'Pune Tourism'}</Link>
          <Link href="/experience">{isMr ? '३डी नकाशा' : '3D Experience'}</Link>
          <Link href="/videos">{isMr ? 'व्हिडिओ' : 'Videos'}</Link>
          <Link href="/journey">{t('nav.journey') || (isMr ? 'माझी सफर' : 'My Journey')}</Link>
          <Link href="/planner">{t('nav.planner')}</Link>
          {isFeatureEnabled('safetyCalendar') && (
            <Link href="/calendar">{isMr ? 'सुरक्षा दिनदर्शिका' : 'Safety Calendar'}</Link>
          )}
          <Link href="/community">{isMr ? 'समुदाय' : 'Community'}</Link>
          <Link href="/milestones">{t('nav.milestones')}</Link>
          <Link href="/blogs">{t('nav.blogs')}</Link>
          <Link href="/help/website-guide">{isMr ? 'मार्गदर्शिका' : 'Website Guide'}</Link>
          <Link href="/about">{t('nav.about') || (isMr ? 'आमच्याबद्दल' : 'About')}</Link>
          <Link href="/data">{isMr ? 'डेटा पद्धत' : 'Data'}</Link>
          <Link href="/privacy">{isMr ? 'गोपनीयता (DPDP)' : 'Privacy'}</Link>
          <Link href="/terms">{isMr ? 'सेवा अटी' : 'Terms'}</Link>
          <Link href="/cookies">{isMr ? 'कुकी धोरण' : 'Cookies'}</Link>
          <button
            type="button"
            onClick={openCookiePreferencesModal}
            style={{
              background: 'none',
              border: 'none',
              padding: 0,
              font: 'inherit',
              color: 'var(--ink-secondary)',
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              gap: 4,
              fontSize: 14,
            }}
          >
            <Cookie size={14} style={{ display: 'inline-block' }} />
            <span>{isMr ? 'कुकी पसंती' : 'Cookie Settings'}</span>
          </button>
        </div>

        {/* Official Civic & Heritage Portals (Authoritative External References) */}
        <div
          style={{
            width: '100%',
            borderTop: '1px solid var(--line)',
            marginTop: 20,
            paddingTop: 16,
            display: 'flex',
            flexDirection: 'column',
            gap: 8,
          }}
        >
          <div style={{ fontSize: 11, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em', color: 'var(--muted)' }}>
            {isMr ? 'शासकीय पर्यटन व वाहतूक दुवे (बाह्य)' : 'External Government & Transit Portals'}
          </div>
          <p style={{ margin: 0, fontSize: 11.5, color: 'var(--muted)' }}>
            {isMr
              ? 'स्वतंत्र मार्गदर्शक — ASI, MTDC, PMC किंवा PMPML शी संलग्न नाही.'
              : 'Independent guide — not affiliated with ASI, MTDC, PMC, or PMPML.'}
          </p>
          <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', fontSize: 12.5 }}>
            <a
              href="https://maharashtratourism.gov.in/"
              target="_blank"
              rel="noopener noreferrer"
              style={{ color: 'var(--ink-secondary)', textDecoration: 'none' }}
            >
              Maharashtra Tourism (MTDC) ↗
            </a>
            <a
              href="https://asi.nic.in/"
              target="_blank"
              rel="noopener noreferrer"
              style={{ color: 'var(--ink-secondary)', textDecoration: 'none' }}
            >
              Archaeological Survey of India (ASI) ↗
            </a>
            <a
              href="https://pmc.gov.in/"
              target="_blank"
              rel="noopener noreferrer"
              style={{ color: 'var(--ink-secondary)', textDecoration: 'none' }}
            >
              Pune Municipal Corporation (PMC) ↗
            </a>
            <a
              href="https://pmpml.org/"
              target="_blank"
              rel="noopener noreferrer"
              style={{ color: 'var(--ink-secondary)', textDecoration: 'none' }}
            >
              PMPML Public Bus Transit ↗
            </a>
            <a
              href="https://www.punemetrorail.org/"
              target="_blank"
              rel="noopener noreferrer"
              style={{ color: 'var(--ink-secondary)', textDecoration: 'none' }}
            >
              Pune Metro Rail ↗
            </a>
          </div>
        </div>

        {/* Social Sharing Options */}
        <div
          style={{
            width: '100%',
            borderTop: '1px solid var(--line)',
            marginTop: 16,
            paddingTop: 16,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: 12,
          }}
        >
          <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--ink)' }}>
            {isMr ? 'पुणे वारसा मार्गदर्शक शेअर करा:' : 'Share Explore Pune Guide:'}
          </div>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
            <a
              href="https://api.whatsapp.com/send?text=Explore%20Pune%20-%20Curated%20Field%20Guide%20to%20Historic%20Forts%2C%20Wadas%20%26%20Trip%20Planner%3A%20https%3A%2F%2Fexplorepune-guide.vercel.app%2F"
              target="_blank"
              rel="noopener noreferrer"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 5,
                padding: '4px 10px',
                borderRadius: 999,
                background: 'var(--primary-light)',
                color: 'var(--primary)',
                border: '1px solid var(--border)',
                fontSize: 12,
                fontWeight: 600,
                textDecoration: 'none',
              }}
            >
              <Share2 size={12} /> WhatsApp
            </a>
            <a
              href="https://twitter.com/intent/tweet?text=Explore%20Pune%20-%20The%20Curated%20Field%20Guide%20to%20Historic%20Forts%2C%20Wadas%20%26%20Trip%20Planner&url=https%3A%2F%2Fexplorepune-guide.vercel.app%2F"
              target="_blank"
              rel="noopener noreferrer"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 5,
                padding: '4px 10px',
                borderRadius: 999,
                background: 'var(--surface-secondary)',
                color: 'var(--ink)',
                border: '1px solid var(--border)',
                fontSize: 12,
                fontWeight: 600,
                textDecoration: 'none',
              }}
            >
              <span aria-hidden="true" style={{ fontWeight: 800 }}>𝕏</span> Twitter / X
            </a>
            <a
              href="https://www.linkedin.com/sharing/share-offsite/?url=https%3A%2F%2Fexplorepune-guide.vercel.app%2F"
              target="_blank"
              rel="noopener noreferrer"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 5,
                padding: '4px 10px',
                borderRadius: 999,
                background: 'var(--surface-secondary)',
                color: 'var(--ink)',
                border: '1px solid var(--border)',
                fontSize: 12,
                fontWeight: 600,
                textDecoration: 'none',
              }}
            >
              <Share2 size={12} /> LinkedIn
            </a>
          </div>
        </div>

        <div
          style={{
            width: '100%',
            borderTop: '1px solid var(--line)',
            marginTop: 20,
            paddingTop: 16,
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: 12,
            fontSize: 12.5,
            color: 'var(--muted)',
          }}
        >
          <div>
            <strong style={{ color: 'var(--ink-secondary)', fontWeight: 600 }}>
              © 2026 Explore Pune. All rights reserved.
            </strong>{' '}
            • Suraj Dhok, Sahil Jadhav & Ishan Kakade
          </div>
          <div>
            {isMr
              ? 'पुणे सांस्कृतिक वारसा, मेट्रो व सार्वजनिक बस मार्गदर्शक'
              : 'Pune Heritage, Culture & Transit Guide'}
          </div>
        </div>
      </div>
    </footer>
  );
}
