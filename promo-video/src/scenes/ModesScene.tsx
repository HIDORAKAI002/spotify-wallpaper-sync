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

const MODES = [
  {
    tag: "THEME 01",
    name: "Monochrome · Shooting Star",
    desc: "Crisp obsidian canvas with beat-locked meteor trails & draggable focus orb.",
    accent: "#1DB954",
    previewBg: "linear-gradient(145deg, #0b0e14, #141824)",
  },
  {
    tag: "THEME 02",
    name: "Album Colors · Beat Pulse",
    desc: "Auto-extracted cover palette breathing in lockstep with low-end transients.",
    accent: "#7C3AED",
    previewBg: "linear-gradient(145deg, #1b102d, #2d1440)",
  },
  {
    tag: "THEME 03",
    name: "Chat Mode · ASCII Rain",
    desc: "Live lyric bubbles & floating glyphs that never bury behind desktop icons.",
    accent: "#38BDF8",
    previewBg: "linear-gradient(145deg, #091824, #0f2536)",
  },
];

export const ModesScene: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();

  // Crisp 3-phase GTA-style flash hit right on scene cut (frames 0..14)
  const flashOpacity = interpolate(frame, [0, 3, 14], [0, 0.7, 0], {
    easing: theme.ease.out,
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  // 3-layer parallax drift
  const bgParallaxX = interpolate(frame, [0, durationInFrames], [20, -20], {
    easing: theme.ease.inOut,
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const fgParallaxX = interpolate(frame, [0, durationInFrames], [-14, 14], {
    easing: theme.ease.inOut,
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  // Fast exit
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

  return (
    <AbsoluteFill
      style={{
        padding: "82px 110px",
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        opacity: exitOpacity,
      }}
    >
      {/* Background parallax glow watermark */}
      <div
        style={{
          position: "absolute",
          top: 90,
          right: 80,
          fontFamily: displayFont,
          fontStyle: "italic",
          fontSize: 220,
          lineHeight: 0.85,
          color: "rgba(255,255,255,0.03)",
          transform: `translateX(${bgParallaxX}px)`,
          pointerEvents: "none",
          userSelect: "none",
        }}
      >
        Themes
      </div>

      {/* Header */}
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
            Instant Visual Themes
          </div>
        </Entrance>
        <div
          style={{
            fontFamily: displayFont,
            fontSize: 84,
            lineHeight: 0.96,
            color: theme.colors.text,
            letterSpacing: "-0.02em",
          }}
        >
          <WordReveal text="Every mood, one click." delay={10} per={6} />
        </div>
      </div>

      {/* 3-Layer Parallax Showcase Cards */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(3, 1fr)",
          gap: 30,
          transform: `translateX(${fgParallaxX}px)`,
        }}
      >
        {MODES.map((mode, idx) => {
          const delay = 26 + idx * 10;
          const sp = spring({
            frame: frame - delay,
            fps,
            config: theme.spring.bouncy,
          });
          const cardOpacity = interpolate(frame - delay, [0, 14], [0, 1], {
            easing: theme.ease.out,
            extrapolateLeft: "clamp",
            extrapolateRight: "clamp",
          });
          const cardY = (1 - sp) * 34;
          const cardScale = 0.94 + sp * 0.06;
          const isFeatured = idx === 0;

          // Shooting star or pulse inside each card preview
          const pulse = 0.5 + 0.5 * Math.sin(frame * 0.1 + idx * 1.8);
          const starSweep = interpolate((frame + idx * 25) % 90, [0, 90], [-40, 420], {
            easing: theme.ease.out,
            extrapolateLeft: "clamp",
            extrapolateRight: "clamp",
          });

          return (
            <div
              key={mode.tag}
              style={{
                opacity: cardOpacity,
                transform: `translateY(${cardY}px) scale(${cardScale})`,
                borderRadius: 22,
                overflow: "hidden",
                background: "rgba(255,255,255,0.03)",
                border: `1px solid ${
                  isFeatured ? "rgba(29,185,84,0.45)" : theme.colors.border
                }`,
                boxShadow: isFeatured
                  ? `0 24px 70px rgba(29,185,84,0.18)`
                  : "0 20px 50px rgba(0,0,0,0.45)",
                display: "flex",
                flexDirection: "column",
              }}
            >
              {/* Live theme preview window */}
              <div
                style={{
                  height: 230,
                  background: mode.previewBg,
                  position: "relative",
                  overflow: "hidden",
                  borderBottom: `1px solid ${theme.colors.border}`,
                }}
              >
                <div
                  style={{
                    position: "absolute",
                    inset: 0,
                    background: `radial-gradient(circle at ${
                      35 + idx * 20
                    }% 45%, ${mode.accent}38, transparent 60%)`,
                    opacity: 0.65 + pulse * 0.35,
                  }}
                />
                {/* Diagonal shooting star / glyph trail */}
                <div
                  style={{
                    position: "absolute",
                    left: starSweep,
                    top: 70 + idx * 24,
                    width: 110,
                    height: 3,
                    borderRadius: 99,
                    background: `linear-gradient(90deg, transparent, ${mode.accent}, #fff)`,
                    transform: "rotate(-16deg)",
                    boxShadow: `0 0 16px ${mode.accent}`,
                  }}
                />
                <div
                  style={{
                    position: "absolute",
                    bottom: 20,
                    left: 24,
                    right: 24,
                    fontFamily: displayFont,
                    fontStyle: "italic",
                    fontSize: 34,
                    color: "#FFFFFF",
                  }}
                >
                  {idx === 0
                    ? "21:55"
                    : idx === 1
                    ? "Beat Reactive"
                    : "♪ Now Singing"}
                </div>
              </div>

              {/* Card copy */}
              <div
                style={{
                  padding: "26px 28px",
                  display: "flex",
                  flexDirection: "column",
                  gap: 10,
                }}
              >
                <span
                  style={{
                    fontFamily: monoFont,
                    fontSize: 12,
                    letterSpacing: "0.16em",
                    color: mode.accent,
                  }}
                >
                  {mode.tag}
                </span>
                <div
                  style={{
                    fontFamily: sansFont,
                    fontSize: 25,
                    fontWeight: 700,
                    color: theme.colors.text,
                    letterSpacing: "-0.02em",
                  }}
                >
                  {mode.name}
                </div>
                <div
                  style={{
                    fontFamily: sansFont,
                    fontSize: 15,
                    lineHeight: 1.5,
                    color: theme.colors.textDim,
                  }}
                >
                  {mode.desc}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Footer note */}
      <Entrance delay={56}>
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 14,
            fontFamily: sansFont,
            fontSize: 18,
            color: theme.colors.textDim,
          }}
        >
          <span
            style={{
              width: 10,
              height: 10,
              borderRadius: "50%",
              background: theme.colors.primary,
              boxShadow: `0 0 12px ${theme.colors.primary}`,
            }}
          />
          Multi-screen smart lock · Auto-updates via GitHub Releases · Lightweight WorkerW engine
        </div>
      </Entrance>

      {/* Crisp flash hit overlay on cut */}
      <AbsoluteFill
        style={{
          background: "#FFFFFF",
          opacity: flashOpacity,
          pointerEvents: "none",
        }}
      />
    </AbsoluteFill>
  );
};
