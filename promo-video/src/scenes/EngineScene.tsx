import React from "react";
import {
  AbsoluteFill,
  interpolate,
  spring,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import { loadFont as loadDisplay } from "@remotion/google-fonts/CormorantGaramond";
import { loadFont as loadSans } from "@remotion/google-fonts/Inter";
import { loadFont as loadMono } from "@remotion/google-fonts/JetBrainsMono";
import { theme } from "../theme";
import { Entrance, WordReveal } from "../components/Layers";

const { fontFamily: displayFont } = loadDisplay("normal", {
  weights: ["600"],
  subsets: ["latin"],
  ignoreTooManyRequestsWarning: true,
});
const { fontFamily: sansFont } = loadSans("normal", {
  weights: ["400", "500", "600", "700"],
  subsets: ["latin"],
  ignoreTooManyRequestsWarning: true,
});
const { fontFamily: monoFont } = loadMono("normal", {
  weights: ["500", "700"],
  subsets: ["latin"],
  ignoreTooManyRequestsWarning: true,
});

const LAYERS = [
  {
    badge: "LAYER 01",
    title: "WinRT GSMTC",
    detail: "Native Windows media session telemetry, play/pause state & live timeline.",
    latency: "4ms",
  },
  {
    badge: "LAYER 02",
    title: "Chrome Bridge",
    detail: "Sub-frame WebSocket hook for instant track switch & synced lyrics fallback.",
    latency: "7ms",
  },
  {
    badge: "LAYER 03",
    title: "CoreAudio + iTunes",
    detail: "WASAPI loopback FFT spectrum paired with HD album artwork & palette.",
    latency: "2ms",
  },
];

export const EngineScene: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();

  // Fast 12-frame exit
  const exitProgress = interpolate(
    frame,
    [durationInFrames - 12, durationInFrames],
    [0, 1],
    {
      easing: theme.ease.in,
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
    }
  );
  const exitOpacity = 1 - exitProgress;
  const exitScale = 1 - exitProgress * 0.04;

  // Animated tabular-nums counters (0 -> target over eased window)
  const countProgress = interpolate(frame, [18, 86], [0, 1], {
    easing: theme.ease.out,
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const fpsVal = Math.round(60 * countProgress);
  const layersVal = Math.max(1, Math.round(3 * countProgress));
  const latencyVal = Math.max(1, Math.round(9 * countProgress));

  // 120 BPM beat pulse (30 frames per beat @ 60fps)
  const beatPhase = (frame % 30) / 30;
  const beatKick = Math.exp(-beatPhase * 4.5);

  return (
    <AbsoluteFill
      style={{
        padding: "76px 110px",
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        opacity: exitOpacity,
        transform: `scale(${exitScale})`,
      }}
    >
      {/* Header row + Hero Counters */}
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "flex-end",
        }}
      >
        <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          <Entrance delay={4}>
            <div
              style={{
                fontFamily: monoFont,
                fontSize: 15,
                letterSpacing: "0.2em",
                color: theme.colors.primary,
                textTransform: "uppercase",
              }}
            >
              3-Layer Self-Healing Engine
            </div>
          </Entrance>
          <div
            style={{
              fontFamily: displayFont,
              fontSize: 82,
              lineHeight: 0.96,
              color: theme.colors.text,
              letterSpacing: "-0.02em",
            }}
          >
            <WordReveal text="Zero drift. Zero drop." delay={10} per={6} />
          </div>
        </div>

        {/* Hero KPI Counters */}
        <Entrance delay={22}>
          <div
            style={{
              display: "flex",
              gap: 44,
              padding: "20px 32px",
              borderRadius: 18,
              background: "rgba(255,255,255,0.035)",
              border: `1px solid ${theme.colors.border}`,
              fontVariantNumeric: "tabular-nums",
            }}
          >
            <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
              <div
                style={{
                  fontFamily: monoFont,
                  fontSize: 42,
                  fontWeight: 700,
                  color: theme.colors.text,
                }}
              >
                {fpsVal} FPS
              </div>
              <div
                style={{
                  fontFamily: sansFont,
                  fontSize: 13,
                  color: theme.colors.textDim,
                  letterSpacing: "0.06em",
                  textTransform: "uppercase",
                }}
              >
                Canvas Lock
              </div>
            </div>

            <div
              style={{
                width: 1,
                background: theme.colors.border,
              }}
            />

            <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
              <div
                style={{
                  fontFamily: monoFont,
                  fontSize: 42,
                  fontWeight: 700,
                  color: theme.colors.primary,
                  textShadow: `0 0 24px ${theme.colors.glow}`,
                }}
              >
                {layersVal} Layers
              </div>
              <div
                style={{
                  fontFamily: sansFont,
                  fontSize: 13,
                  color: theme.colors.textDim,
                  letterSpacing: "0.06em",
                  textTransform: "uppercase",
                }}
              >
                Auto Failover
              </div>
            </div>

            <div
              style={{
                width: 1,
                background: theme.colors.border,
              }}
            />

            <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
              <div
                style={{
                  fontFamily: monoFont,
                  fontSize: 42,
                  fontWeight: 700,
                  color: theme.colors.text,
                }}
              >
                &lt;{latencyVal}ms
              </div>
              <div
                style={{
                  fontFamily: sansFont,
                  fontSize: 13,
                  color: theme.colors.textDim,
                  letterSpacing: "0.06em",
                  textTransform: "uppercase",
                }}
              >
                Audio Sync
              </div>
            </div>
          </div>
        </Entrance>
      </div>

      {/* 3-Layer Staggered Architecture Cards */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(3, 1fr)",
          gap: 28,
        }}
      >
        {LAYERS.map((layer, idx) => {
          const cardDelay = 34 + idx * 8;
          const sp = spring({
            frame: frame - cardDelay,
            fps,
            config: theme.spring.snappy,
          });
          const cardOpacity = interpolate(frame - cardDelay, [0, 14], [0, 1], {
            easing: theme.ease.out,
            extrapolateLeft: "clamp",
            extrapolateRight: "clamp",
          });
          const cardY = (1 - sp) * 26;
          // Subtle idle breathing after entrance
          const breathe =
            frame > cardDelay + 24
              ? Math.sin((frame - cardDelay) * 0.05 + idx * 1.4) * 3
              : 0;

          return (
            <div
              key={layer.badge}
              style={{
                opacity: cardOpacity,
                transform: `translateY(${cardY + breathe}px)`,
                padding: "28px 30px",
                borderRadius: 20,
                background:
                  "linear-gradient(155deg, rgba(255,255,255,0.06), rgba(255,255,255,0.02))",
                border: `1px solid ${theme.colors.border}`,
                display: "flex",
                flexDirection: "column",
                gap: 14,
              }}
            >
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                }}
              >
                <span
                  style={{
                    fontFamily: monoFont,
                    fontSize: 13,
                    color: theme.colors.primary,
                    letterSpacing: "0.14em",
                  }}
                >
                  {layer.badge}
                </span>
                <span
                  style={{
                    fontFamily: monoFont,
                    fontSize: 13,
                    color: theme.colors.textDim,
                    padding: "4px 10px",
                    borderRadius: 999,
                    background: "rgba(255,255,255,0.05)",
                  }}
                >
                  {layer.latency}
                </span>
              </div>
              <div
                style={{
                  fontFamily: sansFont,
                  fontSize: 28,
                  fontWeight: 700,
                  color: theme.colors.text,
                  letterSpacing: "-0.02em",
                }}
              >
                {layer.title}
              </div>
              <div
                style={{
                  fontFamily: sansFont,
                  fontSize: 16,
                  lineHeight: 1.5,
                  color: theme.colors.textDim,
                }}
              >
                {layer.detail}
              </div>
            </div>
          );
        })}
      </div>

      {/* Live 28-bar WASAPI Audio Spectrum synced to 120-BPM */}
      <Entrance delay={56}>
        <div
          style={{
            padding: "22px 32px",
            borderRadius: 18,
            background: "rgba(16, 16, 24, 0.78)",
            border: `1px solid ${theme.colors.border}`,
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 32,
          }}
        >
          <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
            <span
              style={{
                fontFamily: monoFont,
                fontSize: 13,
                letterSpacing: "0.15em",
                color: theme.colors.primary,
              }}
            >
              WASAPI LOOPBACK FFT
            </span>
            <span
              style={{
                fontFamily: sansFont,
                fontSize: 16,
                fontWeight: 600,
                color: theme.colors.text,
              }}
            >
              Real-time 120 BPM Beat Energy
            </span>
          </div>

          <div
            style={{
              flex: 1,
              height: 76,
              display: "flex",
              alignItems: "flex-end",
              justifyContent: "space-between",
              gap: 8,
            }}
          >
            {Array.from({ length: 28 }).map((_, i) => {
              const distFromCenter = Math.abs(i - 13.5) / 13.5;
              const harmonic =
                0.5 +
                0.5 * Math.sin(frame * 0.16 + i * 0.52) * Math.cos(i * 0.27);
              const kickWeight = (1 - distFromCenter * 0.65) * beatKick;
              const rawHeight = 14 + harmonic * 32 + kickWeight * 46;
              const barHeight = Math.min(72, Math.max(10, rawHeight));
              const isPeak = i >= 10 && i <= 17;

              return (
                <div
                  key={i}
                  style={{
                    flex: 1,
                    height: barHeight,
                    borderRadius: 6,
                    background: isPeak
                      ? `linear-gradient(180deg, ${theme.colors.primary}, rgba(29, 185, 84, 0.35))`
                      : `linear-gradient(180deg, rgba(244, 244, 246, 0.72), rgba(124, 58, 237, 0.35))`,
                    boxShadow: isPeak
                      ? `0 0 14px rgba(29, 185, 84, 0.35)`
                      : "none",
                  }}
                />
              );
            })}
          </div>
        </div>
      </Entrance>
    </AbsoluteFill>
  );
};
