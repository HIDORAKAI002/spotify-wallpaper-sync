import { useCurrentFrame, useVideoConfig } from "remotion";
import { beatImpulse, FRAMES_PER_BEAT } from "../utils/timing";

export function useSceneProgress() {
  const frame = useCurrentFrame();
  const { fps, durationInFrames, width, height } = useVideoConfig();

  const progress = Math.max(0, Math.min(1, frame / Math.max(1, durationInFrames - 1)));
  const remainingFrames = Math.max(0, durationInFrames - frame);
  const beat = beatImpulse(frame, 4.4);
  const scaleFactor = width / 1920;

  return {
    frame,
    fps,
    durationInFrames,
    width,
    height,
    scaleFactor,
    progress,
    remainingFrames,
    beat,
    framesPerBeat: FRAMES_PER_BEAT,
  };
}
