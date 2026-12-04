import { useCurrentFrame, useVideoConfig } from "remotion";
import { MotionKeyframe, sampleKeyframes } from "../utils/easing";
import { createSeededRandom } from "../utils/random";

export interface CameraSpec {
  x?: MotionKeyframe[];
  y?: MotionKeyframe[];
  z?: MotionKeyframe[]; // simulated depth -> scale
  scale?: MotionKeyframe[];
  rotateX?: MotionKeyframe[];
  rotateY?: MotionKeyframe[];
  rotateZ?: MotionKeyframe[];
  shakeAmplitude?: number;
  shakeDecayFrames?: number;
  shakeStartFrame?: number;
}

export interface CameraState {
  tx: number;
  ty: number;
  scale: number;
  rotateX: number;
  rotateY: number;
  rotateZ: number;
  shakeX: number;
  shakeY: number;
}

export function useCameraMovement(spec: CameraSpec): CameraState {
  const frame = useCurrentFrame();
  const { width } = useVideoConfig();
  const scaleFactor = width / 1920;

  const tx = spec.x ? sampleKeyframes(frame, spec.x) * scaleFactor : 0;
  const ty = spec.y ? sampleKeyframes(frame, spec.y) * scaleFactor : 0;
  const baseScale = spec.scale ? sampleKeyframes(frame, spec.scale) : 1;
  const zOffset = spec.z ? sampleKeyframes(frame, spec.z) : 0;
  const scale = baseScale * (1 + zOffset * 0.0012);

  const rotateX = spec.rotateX ? sampleKeyframes(frame, spec.rotateX) : 0;
  const rotateY = spec.rotateY ? sampleKeyframes(frame, spec.rotateY) : 0;
  const rotateZ = spec.rotateZ ? sampleKeyframes(frame, spec.rotateZ) : 0;

  let shakeX = 0;
  let shakeY = 0;
  if (spec.shakeAmplitude && spec.shakeAmplitude > 0) {
    const start = spec.shakeStartFrame ?? 0;
    const elapsed = Math.max(0, frame - start);
    const decay = spec.shakeDecayFrames ?? 18;
    const envelope = frame >= start ? Math.exp(-elapsed / decay) : 0;
    const rng = createSeededRandom(frame * 131 + 17);
    shakeX = (rng() - 0.5) * 2 * spec.shakeAmplitude * envelope * scaleFactor;
    shakeY = (rng() - 0.5) * 2 * spec.shakeAmplitude * envelope * scaleFactor;
  }

  return { tx, ty, scale, rotateX, rotateY, rotateZ, shakeX, shakeY };
}
