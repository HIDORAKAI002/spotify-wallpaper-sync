import React from "react";
import { AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import { loadFont as loadDisplay } from "@remotion/google-fonts/CormorantGaramond";
import { loadFont as loadSans } from "@remotion/google-fonts/Inter";
import { loadFont as loadMono } from "@remotion/google-fonts/JetBrainsMono";
import { Entrance, SparkMark, WordReveal } from "../components/Layers";
import { theme } from "../theme";

const { fontFamily: displayFont } = loadDisplay();
const { fontFamily: sansFont } = loadSans();
const { fontFamily: monoFont } = loadMono();

export const HeroScene: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();

  const exitO = interpolate(frame, [durationInFrames - 10, durationInFrames - 1], [1, 0], {
    easing: theme.ease.in,
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const exitY = interpolate(frame, [durationInFrames - 10, durationInFrames - 1], [0, -36], {
    easing: theme.ease.in,
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  const starP = interpolate(frame, [10, 42], [0, 1], {
    easing: theme.ease.out,
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  const badgeScale = spring({ frame: frame - 8, fps, config: theme.spring.snappy });
  const floatY = Math.sin(frame / 26) * 4;

  return (
    <AbsoluteFill
      style={{
        justifyContent: "center",
        alignItems: "center",
        padding: 96,
        opacity: exitO,
        transform: `translateY(${exitY}px)`,
      }}
    >
      {/* Animated Shooting Star Arc Behind Title */}
      <svg
        width={1200}
        height={420}
        viewBox="0 0 1200 420"
        style={{ position: "absolute", pointerEvents: "none", opacity: 0.72 }}
      >
        <defs>
          <linearGradient id="starLine" x1="0%" y1="100%" x2="100%" y2="0%">
            <stop offset="0%" stopColor={theme.colors.primary} stopOpacity="0" />
            <stop offset="75%" stopColor={theme.colors.primary} stopOpacity="0.8" />
            <stop offset="100%" stopColor="#FFFFFF" stopOpacity="1" />
          </linearGradient>
        </defs>
        <line
          x1={120}
          y1={330}
          x2={120 + 960 * starP}
          y2={330 - 240 * starP}
          stroke="url(#starLine)"
          strokeWidth={3}
          strokeLinecap="round"
        />
        <circle
          cx={120 + 960 * starP}
          cy={330 - 240 * starP}
          r={6}
          fill="#FFFFFF"
          opacity={starP > 0.05 ? 1 : 0}
        />
      </svg>

      <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 28, zIndex: 2 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 24, transform: `translateY(${floatY}px)` }}>
          <SparkMark delay={2} size={74} />
          <div
            style={{
              padding: "10px 22px",
              borderRadius: 999,
              border: `1px solid ${theme.colors.border}`,
              background: "rgba(16, 16, 24, 0.8)",
              fontFamily: monoFont,
              fontSize: 18,
              letterSpacing: "0.14em",
              color: theme.colors.primary,
              transform: `scale(${badgeScale})`,
              opacity: badgeScale,
            }}
          >
            WINDOWS 10/11 LIVE WALLPAPER
          </div>
        </div>

        <WordReveal
          text="Spotify Wallpaper Sync"
          delay={12}
          per={4}
          style={{
            fontFamily: displayFont,
            fontStyle: "italic",
            fontWeight: 600,
            fontSize: 112,
            lineHeight: 1.02,
            color: theme.colors.text,
            justifyContent: "center",
          }}
        />

        <Entrance delay={26}>
          <div
            style={{
              fontFamily: sansFont,
              fontSize: 30,
              fontWeight: 400,
              color: theme.colors.textDim,
              letterSpacing: "0.01em",
              textAlign: "center",
              maxWidth: 920,
            }}
          >
            60 FPS synced lyrics, album-art palettes &amp; audio-reactive visuals behind your desktop icons.
          </div>
        </Entrance>
      </div>
    </AbsoluteFill>
  );
};
