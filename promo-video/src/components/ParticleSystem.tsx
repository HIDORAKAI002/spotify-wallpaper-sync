import React, { useMemo } from "react";
import { AbsoluteFill, interpolate, useCurrentFrame, useVideoConfig } from "remotion";
import { createSeededRandom } from "../utils/random";
import { hexToRgba } from "../utils/colors";
import { theme } from "../theme";

interface StarfieldProps {
  count?: number;
  seed?: number;
  color?: string;
  speed?: number;
  opacity?: number;
}

export const DeterministicStarfield: React.FC<StarfieldProps> = ({
  count = 48,
  seed = 404,
  color = theme.colors.warmWhite,
  speed = 0.65,
  opacity = 0.7,
}) => {
  const frame = useCurrentFrame();
  const { width, height } = useVideoConfig();

  const stars = useMemo(() => {
    const rng = createSeededRandom(seed);
    return Array.from({ length: count }).map((_, i) => ({
      id: i,
      x: rng(),
      y: rng(),
      size: 1.5 + rng() * 3.8,
      depth: 0.35 + rng() * 0.9,
      phase: rng() * Math.PI * 2,
      twinkleSpeed: 0.08 + rng() * 0.14,
    }));
  }, [count, seed]);

  return (
    <AbsoluteFill style={{ pointerEvents: "none", opacity }}>
      {stars.map((st) => {
        const pxX = ((st.x + frame * 0.00045 * speed * st.depth) % 1) * width;
        const pxY = st.y * height;
        const twinkle = 0.45 + 0.55 * Math.sin(frame * st.twinkleSpeed + st.phase);
        const s = st.size * (width / 1920);
        return (
          <div
            key={st.id}
            style={{
              position: "absolute",
              left: pxX,
              top: pxY,
              width: s,
              height: s,
              borderRadius: "50%",
              background: color,
              opacity: twinkle * st.depth,
            }}
          />
        );
      })}
    </AbsoluteFill>
  );
};

interface ShootingCometProps {
  x0Pct: number;
  y0Pct: number;
  x1Pct: number;
  y1Pct: number;
  startFrame: number;
  durationFrames: number;
  color?: string;
  headSize?: number;
  trailLength?: number;
}

/**
 * Exact Shooting Star effect faithfully inspired by static/wallpaper.js:
 * 4-point star head + tapering hot-core gradient beam along travel vector.
 */
export const ShootingComet: React.FC<ShootingCometProps> = ({
  x0Pct,
  y0Pct,
  x1Pct,
  y1Pct,
  startFrame,
  durationFrames,
  color = theme.colors.acidLime,
  headSize = 26,
  trailLength = 340,
}) => {
  const frame = useCurrentFrame();
  const { width, height } = useVideoConfig();
  const scaleU = width / 1920;

  const p = interpolate(frame - startFrame, [0, durationFrames], [0, 1], {
    easing: theme.ease.expoOut,
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const fadeOut = interpolate(
    frame - startFrame,
    [durationFrames * 0.72, durationFrames],
    [1, 0],
    { easing: theme.ease.expoIn, extrapolateLeft: "clamp", extrapolateRight: "clamp" }
  );

  if (frame < startFrame || frame > startFrame + durationFrames) return null;

  const x0 = x0Pct * width;
  const y0 = y0Pct * height;
  const x1 = x1Pct * width;
  const y1 = y1Pct * height;
  const cx = x0 + (x1 - x0) * p;
  const cy = y0 + (y1 - y0) * p;

  const angleRad = Math.atan2(y1 - y0, x1 - x0);
  const angleDeg = (angleRad * 180) / Math.PI;
  const beamW = trailLength * scaleU * Math.sin(Math.min(1, p * 2.2) * (Math.PI / 2));
  const hSize = headSize * scaleU;

  return (
    <div
      style={{
        position: "absolute",
        inset: 0,
        pointerEvents: "none",
        opacity: fadeOut,
      }}
    >
      {/* Tapering velocity tail */}
      <div
        style={{
          position: "absolute",
          left: cx,
          top: cy,
          width: beamW,
          height: Math.max(4, 5 * scaleU),
          transformOrigin: "0% 50%",
          transform: `translateY(-50%) rotate(${angleDeg + 180}deg)`,
          background: `linear-gradient(90deg, ${theme.colors.warmWhite}, ${color} 35%, transparent 100%)`,
          borderRadius: 99,
          boxShadow: `0 0 ${24 * scaleU}px ${hexToRgba(color, 0.7)}`,
        }}
      />

      {/* Crisp 4-point star wand head */}
      <svg
        width={hSize * 2}
        height={hSize * 2}
        viewBox="-24 -24 48 48"
        style={{
          position: "absolute",
          left: cx - hSize,
          top: cy - hSize,
          filter: `drop-shadow(0 0 ${14 * scaleU}px ${color})`,
        }}
      >
        <path
          d="M0 -22 L4 -4 L22 0 L4 4 L0 22 L-4 4 L-22 0 L-4 -4 Z"
          fill={theme.colors.warmWhite}
        />
      </svg>
    </div>
  );
};
