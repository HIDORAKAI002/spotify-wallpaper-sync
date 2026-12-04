import React from "react";
import { AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import { loadFont as loadDisplay } from "@remotion/google-fonts/CormorantGaramond";
import { loadFont as loadSans } from "@remotion/google-fonts/Inter";
import { loadFont as loadMono } from "@remotion/google-fonts/JetBrainsMono";
import { Entrance, WordReveal } from "../components/Layers";
import { theme } from "../theme";

const { fontFamily: displayFont } = loadDisplay();
const { fontFamily: sansFont } = loadSans();
const { fontFamily: monoFont } = loadMono();

const FEATURES = [
  { tag: "01", title: "3-Layer Resilient Sync", desc: "WinRT GSMTC + CoreAudio + Chrome Bridge fallback" },
  { tag: "02", title: "5 Visual Engines", desc: "Shooting Star, Constellation, Beat Pulse, Drift & ASCII" },
  { tag: "03", title: "Album-Art Palettes", desc: "Real-time cover extraction, edge glow & blurred art" },
  { tag: "04", title: "Word · Phrase · Chat", desc: "Centered Windows clock, Media Island & auto-updates" },
];

export const FeaturesScene: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();

  const exitO = interpolate(frame, [durationInFrames - 10, durationInFrames - 1], [1, 0], {
    easing: theme.ease.in,
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const exitY = interpolate(frame, [durationInFrames - 10, durationInFrames - 1], [0, -34], {
    easing: theme.ease.in,
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  const bars = 24;

  return (
    <AbsoluteFill
      style={{
        padding: "86px 110px",
        justifyContent: "space-between",
        opacity: exitO,
        transform: `translateY(${exitY}px)`,
      }}
    >
      <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
        <Entrance delay={0}>
          <div
            style={{
              fontFamily: monoFont,
              fontSize: 16,
              letterSpacing: "0.18em",
              color: theme.colors.primary,
            }}
          >
            BUILT FOR SPEED &amp; PRECISION
          </div>
        </Entrance>
        <WordReveal
          text="Your desktop, alive with every beat."
          delay={4}
          per={3}
          style={{
            fontFamily: displayFont,
            fontStyle: "italic",
            fontWeight: 600,
            fontSize: 64,
            color: theme.colors.text,
          }}
        />
      </div>

      {/* 2x2 Staggered Feature Cards */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "1fr 1fr",
          gap: 26,
        }}
      >
        {FEATURES.map((f, i) => {
          const p = spring({ frame: frame - 16 - i * 5, fps, config: theme.spring.smooth });
          const breathe = 1 + Math.sin((frame + i * 12) / 28) * 0.008;
          return (
            <div
              key={f.tag}
              style={{
                padding: "30px 34px",
                borderRadius: 24,
                background: "rgba(16, 16, 24, 0.84)",
                border: `1px solid ${theme.colors.border}`,
                boxShadow: "0 28px 60px -18px rgba(0, 0, 0, 0.65)",
                opacity: p,
                transform: `translateY(${interpolate(p, [0, 1], [32, 0], {
                  extrapolateLeft: "clamp",
                  extrapolateRight: "clamp",
                })}px) scale(${interpolate(p, [0, 1], [0.95, 1], {
                  extrapolateLeft: "clamp",
                  extrapolateRight: "clamp",
                }) * breathe})`,
                display: "flex",
                flexDirection: "column",
                gap: 10,
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
                <span
                  style={{
                    fontFamily: monoFont,
                    fontSize: 15,
                    color: theme.colors.primary,
                    padding: "4px 10px",
                    borderRadius: 8,
                    background: `${theme.colors.primary}1F`,
                  }}
                >
                  {f.tag}
                </span>
                <span style={{ fontFamily: sansFont, fontSize: 28, fontWeight: 600, color: theme.colors.text }}>
                  {f.title}
                </span>
              </div>
              <div style={{ fontFamily: sansFont, fontSize: 20, color: theme.colors.textDim, lineHeight: 1.4 }}>
                {f.desc}
              </div>
            </div>
          );
        })}
      </div>

      {/* Live Audio Spectrum Visualizer Strip */}
      <Entrance delay={28}>
        <div
          style={{
            height: 68,
            display: "flex",
            alignItems: "flex-end",
            justifyContent: "center",
            gap: 10,
          }}
        >
          {Array.from({ length: bars }).map((_, b) => {
            const h = 14 + Math.abs(Math.sin(frame * 0.19 + b * 0.52)) * 46;
            return (
              <div
                key={b}
                style={{
                  width: 8,
                  height: h,
                  borderRadius: 99,
                  background: b % 4 === 0 ? theme.colors.primary : "rgba(244, 244, 246, 0.32)",
                }}
              />
            );
          })}
        </div>
      </Entrance>
    </AbsoluteFill>
  );
};
