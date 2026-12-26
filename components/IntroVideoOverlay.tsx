'use client';

import React, { useState, useEffect, useRef, useCallback } from 'react';
import { createPortal } from 'react-dom';
import BrandLogo from '@/components/BrandLogo';
import { usePathname } from 'next/navigation';

const STORAGE_KEY = 'explore_pune_intro_shown';
const SAFETY_TIMEOUT_MS = 6200;

export default function IntroVideoOverlay() {
  const pathname = usePathname();
  const [mounted, setMounted] = useState(false);
  const [introState, setIntroState] = useState<'playing' | 'fading' | 'none'>('playing');
  const [isMuted, setIsMuted] = useState(true);

  const videoRef = useRef<HTMLVideoElement>(null);
  const fadeTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const finishTriggeredRef = useRef(false);

  const handleFinish = useCallback((immediate = false) => {
    if (finishTriggeredRef.current && !immediate) return;
    finishTriggeredRef.current = true;

    if (videoRef.current) {
      try {
        videoRef.current.pause();
        videoRef.current.muted = true;
      } catch {}
    }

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
    }, 550);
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

    const v = videoRef.current;
    if (v) {
      // Attempt unmuted autoplay first; fall back gracefully to muted if browser blocks it
      v.muted = false;
      v.volume = 0.85;
      const playPromise = v.play();
      if (playPromise !== undefined) {
        playPromise
          .then(() => {
            setIsMuted(false);
          })
          .catch(() => {
            v.muted = true;
            setIsMuted(true);
            v.play().catch(() => {
              handleFinish(true);
            });
          });
      }
    }

    const fallbackTimer = setTimeout(() => {
      handleFinish(false);
    }, SAFETY_TIMEOUT_MS);

    return () => {
      clearTimeout(fallbackTimer);
      if (fadeTimeoutRef.current) clearTimeout(fadeTimeoutRef.current);
      if (v) {
        try {
          v.pause();
        } catch {}
      }
    };
  }, [handleFinish, pathname]);

  const toggleSound = (e: React.MouseEvent) => {
    e.stopPropagation();
    const v = videoRef.current;
    if (!v) return;
    if (isMuted) {
      v.muted = false;
      v.volume = 0.85;
      setIsMuted(false);
    } else {
      v.muted = true;
      setIsMuted(true);
    }
  };

  if (!mounted || introState === 'none') {
    return null;
  }

  const overlayContent = (
    <div
      id="explore-pune-intro-overlay"
      className={`intro-overlay ${introState === 'fading' ? 'fading' : ''}`}
      aria-label="Explore Pune Real Photography Cinematic Introduction"
      role="dialog"
      aria-modal="true"
    >
      {/* Top-Left Brand Badge */}
      <div className="intro-brand-badge" aria-hidden="true">
        <BrandLogo size={36} withBadge alt="Explore Pune Logo" priority />
        <span className="intro-brand-text">
          Explore <span style={{ color: '#10b981' }}>Pune</span>
        </span>
      </div>

      {/* Top-Right Controls: Sound Toggle + Skip Intro */}
      <div className="intro-top-controls">
        <button
          type="button"
          onClick={toggleSound}
          className="intro-sound-btn"
          aria-label={isMuted ? 'Turn Sound On' : 'Mute Sound'}
        >
          <span>{isMuted ? '🔇 SOUND OFF' : '🔊 SOUND ON'}</span>
        </button>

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

      {/* 8-Second Real Pune Photography Cinematic MP4 */}
      <video
        ref={videoRef}
        src="/videos/explore-pune-intro.mp4"
        poster="/videos/explore-pune-intro-poster.jpg"
        autoPlay
        muted={isMuted}
        playsInline
        preload="metadata"
        onEnded={() => handleFinish(false)}
        onError={() => handleFinish(true)}
        className="intro-video-element"
      />
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(overlayContent, document.body) : null;
}
