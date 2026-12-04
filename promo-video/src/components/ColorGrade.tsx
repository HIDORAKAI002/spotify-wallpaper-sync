import React from "react";
import { AbsoluteFill, useCurrentFrame } from "remotion";
import { theme } from "../theme";
import { hexToRgba } from "../utils/colors";

interface ColorGradeProps {
  tintColor?: string;
  tintOpacity?: number;
  vignetteStrength?: number;
  grainOpacity?: number;
}

/**
 * Layer 4 & 5: Unifying expressive grade wash + deterministic 35mm SVG fractal grain + lens vignette.
 */
export const MasterGradeAndGrain: React.FC<ColorGradeProps> = ({
  tintColor = theme.colors.cobalt,
  tintOpacity = 0.1,
  vignetteStrength = 0.34,
  grainOpacity = 0.042,
}) => {
  const frame = useCurrentFrame();
  const grainSvg = `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='220' height='220'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.88' numOctaves='2'/%3E%3C/filter%3E%3Crect width='220' height='220' filter='url(%23n)' opacity='0.5'/%3E%3C/svg%3E")`;

  return (
    <AbsoluteFill style={{ pointerEvents: "none" }}>
      {/* Soft expressive tonal wash */}
      <AbsoluteFill
        style={{
          background: `radial-gradient(circle at 80% 18%, ${hexToRgba(tintColor, tintOpacity)}, transparent 62%)`,
          mixBlendMode: "screen",
        }}
      />

      {/* Film texture grain */}
      <AbsoluteFill
        style={{
          backgroundImage: grainSvg,
          backgroundSize: "360px",
          backgroundPosition: `${(frame * 19) % 360}px ${(frame * 31) % 360}px`,
          opacity: grainOpacity,
          mixBlendMode: "overlay",
        }}
      />

      {/* Optical lens vignette */}
      <AbsoluteFill
        style={{
          background: `radial-gradient(ellipse at center, transparent 54%, rgba(4, 4, 8, ${vignetteStrength}) 100%)`,
        }}
      />
    </AbsoluteFill>
  );
};
