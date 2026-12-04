import React from "react";
import { AbsoluteFill, interpolate, useCurrentFrame, useVideoConfig } from "remotion";
import { theme } from "../theme";
import { hexToRgba } from "../utils/colors";

interface DirectionalWhipOverlayProps {
  triggerFrame: number; // local frame within parent Sequence
  durationFrames?: number;
  color?: string;
}

/**
 * Rapid shutter swipe + optical streak overlay to stitch cuts smoothly with kinetic energy.
 */
export const DirectionalWhipOverlay: React.FC<DirectionalWhipOverlayProps> = ({
  triggerFrame,
  durationFrames = 14,
  color = theme.colors.orange,
}) => {
  const frame = useCurrentFrame();
  const { width } = useVideoConfig();

  const rel = frame - triggerFrame;
  if (rel < 0 || rel > durationFrames) return null;

  const p = interpolate(rel, [0, durationFrames], [0, 1], {
    easing: theme.ease.snapWhip,
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const x = interpolate(p, [0, 1], [-width * 1.25, width * 1.25], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  return (
    <AbsoluteFill style={{ pointerEvents: "none", overflow: "hidden" }}>
      <div
        style={{
          position: "absolute",
          top: "-10%",
          left: x,
          width: width * 0.42,
          height: "120%",
          transform: "skewX(-14deg)",
          background: `linear-gradient(90deg, transparent, ${hexToRgba(color, 0.85)} 42%, ${theme.colors.warmWhite} 54%, transparent)`,
        }}
      />
    </AbsoluteFill>
  );
};

interface OpticalFlashProps {
  triggerFrame: number;
  peakOpacity?: number;
  decayFrames?: number;
  color?: string;
}

export const OpticalFlash: React.FC<OpticalFlashProps> = ({
  triggerFrame,
  peakOpacity = 0.68,
  decayFrames = 11,
  color = theme.colors.warmWhite,
}) => {
  const frame = useCurrentFrame();
  const rel = frame - triggerFrame;
  if (rel < 0 || rel > decayFrames) return null;

  const opacity = interpolate(
    rel,
    [0, 2, decayFrames],
    [0, peakOpacity, 0],
    { easing: theme.ease.expoOut, extrapolateLeft: "clamp", extrapolateRight: "clamp" }
  );

  return (
    <AbsoluteFill
      style={{
        backgroundColor: color,
        opacity,
        pointerEvents: "none",
      }}
    />
  );
};

/**
 * Recreates the app's authentic 3-phase Play/Switch Transition ("gta_transition")
 * from static/wallpaper.js: crisp color-split bands + flash shutter sweep.
 */
export const GtaThreePhaseWipe: React.FC<{
  triggerFrame: number;
  durationFrames?: number;
}> = ({ triggerFrame, durationFrames = 18 }) => {
  const frame = useCurrentFrame();
  const rel = frame - triggerFrame;
  if (rel < 0 || rel > durationFrames) return null;

  const p = interpolate(rel, [0, durationFrames], [0, 1], {
    easing: theme.ease.expoInOut,
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  const bands = [theme.colors.amber, theme.colors.cobalt, theme.colors.crimson];

  return (
    <AbsoluteFill style={{ pointerEvents: "none" }}>
      {bands.map((col, idx) => {
        const bandPhase = interpolate(
          p,
          [idx * 0.12, Math.min(1, idx * 0.12 + 0.6)],
          [0, 1],
          { easing: theme.ease.expoOut, extrapolateLeft: "clamp", extrapolateRight: "clamp" }
        );
        const alpha = Math.sin(bandPhase * Math.PI) * 0.42;
        return (
          <div
            key={col}
            style={{
              position: "absolute",
              inset: 0,
              background: `linear-gradient(${110 + idx * 14}deg, transparent ${bandPhase * 40}%, ${hexToRgba(col, alpha)} ${bandPhase * 55 + 15}%, transparent 90%)`,
            }}
          />
        );
      })}
    </AbsoluteFill>
  );
};
