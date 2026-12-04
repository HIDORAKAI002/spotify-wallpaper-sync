import React from "react";
import { AbsoluteFill, useCurrentFrame } from "remotion";
import { theme } from "../theme";
import { hexToRgba } from "../utils/colors";

interface AtmosphericStageProps {
  baseColor: string;
  keyLightColor: string;
  rimLightColor: string;
  intensity?: number;
}

/**
 * Fast GPU-friendly volumetric studio wash (replaces heavy blur divs for crisp 4K speed).
 */
export const AtmosphericStage: React.FC<AtmosphericStageProps> = ({
  baseColor,
  keyLightColor,
  rimLightColor,
  intensity = 1,
}) => {
  const frame = useCurrentFrame();
  const xDrift = Math.sin(frame * 0.032) * 8;
  const yDrift = Math.cos(frame * 0.025) * 6;

  return (
    <AbsoluteFill
      style={{
        backgroundColor: baseColor,
        backgroundImage: `
          radial-gradient(ellipse 68% 62% at ${24 + xDrift}% ${22 + yDrift}%, ${hexToRgba(keyLightColor, 0.28 * intensity)}, transparent 65%),
          radial-gradient(ellipse 58% 54% at ${78 - xDrift}% ${78 - yDrift}%, ${hexToRgba(rimLightColor, 0.22 * intensity)}, transparent 68%)
        `,
      }}
    />
  );
};

interface AnamorphicSweepProps {
  color: string;
  opacity?: number;
  yPct?: number;
}

export const AnamorphicBeam: React.FC<AnamorphicSweepProps> = ({
  color,
  opacity = 0.55,
  yPct = 50,
}) => {
  const frame = useCurrentFrame();
  const shimmer = 0.8 + 0.2 * Math.sin(frame * 0.14);

  return (
    <div
      style={{
        position: "absolute",
        left: 0,
        right: 0,
        top: `${yPct}%`,
        height: 4,
        transform: "translateY(-50%)",
        background: `linear-gradient(90deg, transparent 5%, ${hexToRgba(color, opacity * shimmer)} 50%, transparent 95%)`,
        boxShadow: `0 0 64px 12px ${hexToRgba(color, opacity * 0.45)}`,
        pointerEvents: "none",
      }}
    />
  );
};
