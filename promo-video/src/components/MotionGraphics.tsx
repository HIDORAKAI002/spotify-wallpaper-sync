import React from "react";
import { interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import { theme } from "../theme";
import { beatImpulse } from "../utils/timing";
import { hexToRgba } from "../utils/colors";

interface WandLogoMarkProps {
  size?: number;
  delay?: number;
  accent?: string;
  showFrame?: boolean;
  showOrbitals?: boolean;
}

/**
 * Vector recreation of assets/logo.png — rounded obsidian squircle + 4-point shooting-star wand.
 * Draws SVG path length dynamically for crisp macro hero reveals at any resolution up to 4K+.
 */
export const WandLogoMark: React.FC<WandLogoMarkProps> = ({
  size = 180,
  delay = 0,
  accent = theme.colors.acidLime,
  showFrame = true,
  showOrbitals = true,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const scaleSpring = spring({
    frame: frame - delay,
    fps,
    config: theme.spring.impact,
  });
  const starSpring = spring({
    frame: frame - delay - 5,
    fps,
    config: theme.spring.snappy,
  });
  const beamProgress = interpolate(frame - delay - 2, [0, 18], [0, 1], {
    easing: theme.ease.expoOut,
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  const orbitRot = (frame - delay) * 0.9;
  const starPulse = 1 + beatImpulse(frame, 4.0) * 0.06;

  return (
    <div
      style={{
        position: "relative",
        width: size,
        height: size,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        transform: `scale(${0.75 + scaleSpring * 0.25})`,
        opacity: scaleSpring,
      }}
    >
      {showOrbitals && (
        <svg
          width={size * 1.6}
          height={size * 1.6}
          viewBox="0 0 200 200"
          style={{
            position: "absolute",
            transform: `rotate(${orbitRot}deg)`,
            opacity: starSpring * 0.55,
            pointerEvents: "none",
          }}
        >
          <circle
            cx="100"
            cy="100"
            r="88"
            fill="none"
            stroke={accent}
            strokeWidth="1.2"
            strokeDasharray="16 12 4 12"
          />
          <circle
            cx="100"
            cy="100"
            r="72"
            fill="none"
            stroke={theme.colors.warmWhite}
            strokeOpacity="0.25"
            strokeWidth="0.9"
            strokeDasharray="3 8"
          />
        </svg>
      )}

      <svg
        width={size}
        height={size}
        viewBox="0 0 100 100"
        style={{
          overflow: "visible",
          filter: `drop-shadow(0 0 ${size * 0.14}px ${hexToRgba(accent, 0.38)})`,
        }}
      >
        {showFrame && (
          <rect
            x="4"
            y="4"
            width="92"
            height="92"
            rx="24"
            fill="#07070B"
            stroke={hexToRgba(accent, 0.45)}
            strokeWidth="2"
          />
        )}

        {/* Diagonal shooting wand beam */}
        <line
          x1={23}
          y1={77}
          x2={23 + (61 - 23) * beamProgress}
          y2={77 + (39 - 77) * beamProgress}
          stroke={theme.colors.warmWhite}
          strokeWidth="9.5"
          strokeLinecap="butt"
        />

        {/* Crisp 4-point star matching assets/logo.png */}
        <g
          transform={`translate(62 38) scale(${starSpring * starPulse})`}
          style={{ transformOrigin: "0 0" }}
        >
          <path
            d="M0 -21 L4.8 -4.8 L21 0 L4.8 4.8 L0 21 L-4.8 4.8 L-21 0 L-4.8 -4.8 Z"
            fill={theme.colors.warmWhite}
          />
        </g>
      </svg>
    </div>
  );
};

interface WasapiSpectrumProps {
  bars?: number;
  widthPx: number;
  heightPx: number;
  primaryColor?: string;
  secondaryColor?: string;
}

/**
 * Real-time deterministic 28-bar FFT Spectrum modeled after audio_analyzer.py (Bass/Mids/Highs + Beat)
 */
export const WasapiSpectrum: React.FC<WasapiSpectrumProps> = ({
  bars = 28,
  widthPx,
  heightPx,
  primaryColor = theme.colors.acidLime,
  secondaryColor = theme.colors.cobalt,
}) => {
  const frame = useCurrentFrame();
  const beat = beatImpulse(frame, 4.5);

  return (
    <div
      style={{
        width: widthPx,
        height: heightPx,
        display: "flex",
        alignItems: "flex-end",
        justifyContent: "space-between",
        gap: Math.max(4, Math.round(widthPx / (bars * 2.8))),
      }}
    >
      {Array.from({ length: bars }).map((_, i) => {
        const norm = i / (bars - 1);
        const bassWeight = Math.max(0, 1 - norm * 2.1);
        const midWave =
          0.5 +
          0.5 *
            Math.sin(frame * 0.24 + i * 0.58) *
            Math.cos(frame * 0.11 - i * 0.31);
        const level = Math.min(
          1,
          Math.max(0.14, 0.18 + midWave * 0.42 + beat * (0.28 + bassWeight * 0.36))
        );
        const isBassFocus = i < 9;

        return (
          <div
            key={i}
            style={{
              flex: 1,
              height: `${Math.round(level * 100)}%`,
              borderRadius: 99,
              background: isBassFocus
                ? `linear-gradient(180deg, ${primaryColor}, ${hexToRgba(primaryColor, 0.3)})`
                : `linear-gradient(180deg, ${theme.colors.warmWhite}, ${hexToRgba(secondaryColor, 0.38)})`,
              boxShadow: isBassFocus
                ? `0 0 18px ${hexToRgba(primaryColor, 0.42)}`
                : "none",
            }}
          />
        );
      })}
    </div>
  );
};
