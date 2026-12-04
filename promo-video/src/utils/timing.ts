import { theme } from "../theme";

export const BPM = theme.timing.bpm;
export const FPS = theme.timing.fps;
export const FRAMES_PER_BEAT = (FPS * 60) / BPM; // 15 frames per beat @ 30 FPS / 120 BPM

/**
 * Returns 0..1 saw-decay pulse peaking cleanly at the start of every musical beat.
 */
export function beatImpulse(frame: number, decayRate = 4.2, beatOffset = 0): number {
  const shifted = Math.max(0, frame - beatOffset);
  const phase = (shifted % FRAMES_PER_BEAT) / FRAMES_PER_BEAT;
  return Math.exp(-phase * decayRate);
}

/**
 * Returns integer beat index since composition start.
 */
export function beatIndex(frame: number): number {
  return Math.floor(frame / FRAMES_PER_BEAT);
}

/**
 * Normalizes unit scaling relative to 4K width (3840) so layouts stay crisp at both 1080p and 4K.
 */
export function px(baseAt1080: number, width = 3840): number {
  return baseAt1080 * (width / 1920);
}
