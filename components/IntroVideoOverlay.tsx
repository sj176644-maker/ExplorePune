'use client';

import React, { useState, useEffect, useRef, useCallback } from 'react';
import { createPortal } from 'react-dom';
import BrandLogo from '@/components/BrandLogo';
import { usePathname } from 'next/navigation';

const STORAGE_KEY = 'explore_pune_intro_shown';
const GATE_OPEN_DELAY_MS = 850;
const INTRO_FINISH_MS = 3200;
const SAFETY_TIMEOUT_MS = 4500;

interface GateCard {
  title: string;
  subtitle: string;
  image: string;
  side: 'left' | 'right';
  slot: 'top' | 'bottom';
}

const GATE_CARDS: GateCard[] = [
  {
    title: 'Shaniwar Wada',
    subtitle: 'Peshwa Citadel · 1732',
    image: '/images/places/shaniwar-wada.jpg',
    side: 'left',
    slot: 'top',
  },
  {
    title: 'Sinhagad Fort',
    subtitle: 'Sahyadri Bastion · 1,312m',
    image: '/images/places/sinhagad-fort.jpg',
    side: 'left',
    slot: 'bottom',
  },
  {
    title: 'Aga Khan Palace',
    subtitle: 'Heritage Monument · 1892',
    image: '/images/places/aga-khan-palace.jpg',
    side: 'right',
    slot: 'top',
  },
  {
    title: 'Pataleshwar Caves',
    subtitle: 'Rashtrakuta Rock-Cut · 8th C',
    image: '/images/places/pataleshwar-cave-temple.jpg',
    side: 'right',
    slot: 'bottom',
  },
];

export default function IntroVideoOverlay() {
  const pathname = usePathname();
  const [mounted, setMounted] = useState(false);
  const [introState, setIntroState] = useState<'dealing' | 'opening' | 'fading' | 'none'>('dealing');

  const fadeTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const finishTriggeredRef = useRef(false);

  const handleFinish = useCallback((immediate = false) => {
    if (finishTriggeredRef.current && !immediate) return;
    finishTriggeredRef.current = true;

    try {
      sessionStorage.setItem(STORAGE_KEY, 'true');
      document.documentElement.classList.remove('intro-active');
      document.documentElement.classList.add('intro-dismissed');
    } catch {}

    if (immediate) {
      setIntroState('none');
      return;
    }

    setIntroState('fading');
    fadeTimeoutRef.current = setTimeout(() => {
      setIntroState('none');
      try {
        document.documentElement.classList.remove('intro-active');
      } catch {}
    }, 450);
  }, []);

  const handleSkip = useCallback(
    (e: React.MouseEvent) => {
      e.stopPropagation();
      handleFinish(true);
    },
    [handleFinish]
  );

  useEffect(() => {
    if (typeof window === 'undefined') return;
    setMounted(true);

    // Only show on homepage entry
    if (pathname !== '/') {
      try {
        document.documentElement.classList.remove('intro-active');
        document.documentElement.classList.add('intro-dismissed');
      } catch {}
      setIntroState('none');
      return;
    }

    // Bot & crawler bypass for instant SEO/LCP
    const isBot =
      typeof navigator !== 'undefined' &&
      (navigator.webdriver ||
        /bot|googlebot|crawler|spider|robot|crawling|lighthouse|seoptimer|headlesschrome|ptst/i.test(
          navigator.userAgent
        ));
    if (isBot) {
      try {
        sessionStorage.setItem(STORAGE_KEY, 'true');
        document.documentElement.classList.remove('intro-active');
        document.documentElement.classList.add('intro-dismissed');
      } catch {}
      setIntroState('none');
      return;
    }

    // Respect reduced-motion accessibility preference
    const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced) {
      try {
        sessionStorage.setItem(STORAGE_KEY, 'true');
        document.documentElement.classList.remove('intro-active');
        document.documentElement.classList.add('intro-dismissed');
      } catch {}
      setIntroState('none');
      return;
    }

    // Play strictly once per browser session
    try {
      if (sessionStorage.getItem(STORAGE_KEY) === 'true') {
        document.documentElement.classList.remove('intro-active');
        document.documentElement.classList.add('intro-dismissed');
        setIntroState('none');
        return;
      }
      document.documentElement.classList.add('intro-active');
      document.documentElement.classList.remove('intro-dismissed');
    } catch {
      setIntroState('none');
      return;
    }

    const openTimer = setTimeout(() => {
      setIntroState((prev) => (prev === 'dealing' ? 'opening' : prev));
    }, GATE_OPEN_DELAY_MS);

    const finishTimer = setTimeout(() => {
      handleFinish(false);
    }, INTRO_FINISH_MS);

    const safetyTimer = setTimeout(() => {
      handleFinish(false);
    }, SAFETY_TIMEOUT_MS);

    return () => {
      clearTimeout(openTimer);
      clearTimeout(finishTimer);
      clearTimeout(safetyTimer);
      if (fadeTimeoutRef.current) clearTimeout(fadeTimeoutRef.current);
    };
  }, [handleFinish, pathname]);

  if (!mounted || introState === 'none') {
    return null;
  }

  const isOpening = introState === 'opening' || introState === 'fading';
  const leftCards = GATE_CARDS.filter((c) => c.side === 'left');
  const rightCards = GATE_CARDS.filter((c) => c.side === 'right');

  const overlayContent = (
    <div
      id="explore-pune-intro-overlay"
      className={`intro-overlay intro-gate-overlay ${isOpening ? 'gates-opening' : ''} ${
        introState === 'fading' ? 'fading' : ''
      }`}
      aria-label="Explore Pune Card Gate Introduction"
      role="dialog"
      aria-modal="true"
      onClick={handleSkip}
    >
      {/* Top-Left Brand Badge */}
      <div className="intro-brand-badge" aria-hidden="true">
        <BrandLogo size={36} withBadge alt="Explore Pune Logo" priority />
        <span className="intro-brand-text">
          Explore <span style={{ color: '#10b981' }}>Pune</span>
        </span>
      </div>

      {/* Top-Right Skip Control */}
      <div className="intro-top-controls">
        <button
          type="button"
          onClick={handleSkip}
          className="intro-skip-btn"
          aria-label="Skip Intro"
        >
          <span>SKIP INTRO</span>
          <span aria-hidden="true">✕</span>
        </button>
      </div>

      {/* Left Gate Wing with Heritage Cards */}
      <div className={`intro-gate-wing intro-gate-left ${isOpening ? 'open' : ''}`}>
        <div className="intro-gate-grid">
          {leftCards.map((card, idx) => (
            <div
              key={card.title}
              className={`intro-gate-card intro-gate-card-left slot-${card.slot}`}
              style={{ animationDelay: `${idx * 110}ms` }}
            >
              <img src={card.image} alt={card.title} className="intro-gate-card-img" />
              <div className="intro-gate-card-scrim" />
              <div className="intro-gate-card-meta">
                <span className="intro-gate-card-title">{card.title}</span>
                <span className="intro-gate-card-sub">{card.subtitle}</span>
              </div>
            </div>
          ))}
        </div>
        <div className="intro-gate-brass-seam" aria-hidden="true" />
      </div>

      {/* Right Gate Wing with Heritage Cards */}
      <div className={`intro-gate-wing intro-gate-right ${isOpening ? 'open' : ''}`}>
        <div className="intro-gate-grid">
          {rightCards.map((card, idx) => (
            <div
              key={card.title}
              className={`intro-gate-card intro-gate-card-right slot-${card.slot}`}
              style={{ animationDelay: `${(idx + 1) * 110}ms` }}
            >
              <img src={card.image} alt={card.title} className="intro-gate-card-img" />
              <div className="intro-gate-card-scrim" />
              <div className="intro-gate-card-meta">
                <span className="intro-gate-card-title">{card.title}</span>
                <span className="intro-gate-card-sub">{card.subtitle}</span>
              </div>
            </div>
          ))}
        </div>
        <div className="intro-gate-brass-seam" aria-hidden="true" />
      </div>

      {/* Center Crest Seal that parts as the gates open */}
      <div className={`intro-gate-seal ${isOpening ? 'unlocked' : ''}`} aria-hidden="true">
        <div className="intro-gate-seal-ring" />
        <div className="intro-gate-seal-core">
          <BrandLogo size={54} withBadge alt="Explore Pune Crest" priority />
          <div className="intro-gate-seal-title">EXPLORE PUNE</div>
          <div className="intro-gate-seal-sub">पुणे दर्शनाचे प्रवेशद्वार</div>
        </div>
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(overlayContent, document.body) : null;
}
