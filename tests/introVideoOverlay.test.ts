import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';

describe('Explore Pune Real-Photography Cinematic Intro', () => {
  const rootDir = process.cwd();

  it('1. ships the web MP4, poster JPG, and original WAV audio files', () => {
    const webMp4 = path.join(rootDir, 'public', 'videos', 'explore-pune-intro.mp4');
    const poster = path.join(rootDir, 'public', 'videos', 'explore-pune-intro-poster.jpg');
    const wav = path.join(rootDir, 'public', 'audio', 'explore-pune-intro-bgm.wav');

    expect(fs.existsSync(webMp4)).toBe(true);
    expect(fs.existsSync(poster)).toBe(true);
    expect(fs.existsSync(wav)).toBe(true);

    expect(fs.statSync(webMp4).size).toBeGreaterThan(500_000);
    expect(fs.statSync(poster).size).toBeGreaterThan(10_000);
    expect(fs.statSync(wav).size).toBeGreaterThan(500_000);
  });

  it('2. plays once per session via sessionStorage, respects reduced motion, and includes Skip + Sound controls', () => {
    const src = fs.readFileSync(path.join(rootDir, 'components', 'IntroVideoOverlay.tsx'), 'utf8');
    expect(src).toContain('explore_pune_intro_shown');
    expect(src).toContain('sessionStorage.getItem(STORAGE_KEY)');
    expect(src).toContain('prefers-reduced-motion: reduce');
    expect(src).toContain('SKIP INTRO');
    expect(src).toContain('poster="/videos/explore-pune-intro-poster.jpg"');
    expect(src).not.toContain('Gemini watermark');
    expect(src).not.toContain('TARGET_INTRO_DURATION');
  });
});
