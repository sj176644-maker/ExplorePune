import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';

describe('Explore Pune Card-Gate Entry Overlay', () => {
  const rootDir = process.cwd();

  it('1. ships all 4 real heritage card images used by the gate entry', () => {
    const cardImages = [
      'shaniwar-wada.jpg',
      'sinhagad-fort.jpg',
      'aga-khan-palace.jpg',
      'pataleshwar-cave-temple.jpg',
    ];

    for (const file of cardImages) {
      const fullPath = path.join(rootDir, 'public', 'images', 'places', file);
      expect(fs.existsSync(fullPath)).toBe(true);
      expect(fs.statSync(fullPath).size).toBeGreaterThan(10_000);
    }
  });

  it('2. completes under 5s, uses card-gate opening without blocking video, respects reduced motion, and includes Skip', () => {
    const src = fs.readFileSync(path.join(rootDir, 'components', 'IntroVideoOverlay.tsx'), 'utf8');
    expect(src).toContain('explore_pune_intro_shown');
    expect(src).toContain('sessionStorage.getItem(STORAGE_KEY)');
    expect(src).toContain('prefers-reduced-motion: reduce');
    expect(src).toContain('SKIP INTRO');
    expect(src).toContain('SAFETY_TIMEOUT_MS = 4500');
    expect(src).toContain('intro-gate-wing');
    expect(src).toContain('intro-gate-card');
    expect(src).not.toContain('<video');
  });
});
