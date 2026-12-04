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

export const HookScene: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();

  // Fast 12-frame exit
  const exitP = interpolate(frame, [durationInFrames - 14, durationInFrames - 1], [0, 1], {
    easing: theme.ease.in,
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const exitO = 1 - exitP;
  const exitScale = 1 - exitP * 0.06;

  // Fast shooting star slash within first 30 frames (0.5s)
  const starHead = interpolate(frame, [6, 38], [0, 1], {
    easing: theme.ease.out,
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const starTail = interpolate(frame, [16, 48], [0, 0.82], {
    easing: theme.ease.out,
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  // Hero pill pops 5 frames after "alive." lands
  const alivePill = spring({ frame: frame - 32, fps, config: theme.spring.bouncy });
  const floatY = Math.sin(frame / 28) * 4;

  return (
    <AbsoluteFill
      style={{
        justifyContent: "center",
        alignItems: "center",
        padding: 100,
        opacity: exitO,
        transform: `scale(${exitScale})`,
      }}
    >
      {/* Diagonal Shooting Star Trail */}
      <svg
        width={1600}
        height={600}
        viewBox="0 0 1600 600"
        style={{ position: "absolute", pointerEvents: "none" }}
      >
        <defs>
          <linearGradient id="heroSlash" x1="0%" y1="100%" x2="100%" y2="0%">
            <stop offset="0%" stopColor={theme.colors.primary} stopOpacity="0" />
            <stop offset="70%" stopColor={theme.colors.primary} stopOpacity="0.9" />
            <stop offset="100%" stopColor="#FFFFFF" stopOpacity="1" />
          </linearGradient>
        </defs>
        <line
          x1={160 + 1280 * starTail}
          y1={490 - 380 * starTail}
          x2={160 + 1280 * starHead}
          y2={490 - 380 * starHead}
          stroke="url(#heroSlash)"
          strokeWidth={4}
          strokeLinecap="round"
        />
        <circle
          cx={160 + 1280 * starHead}
          cy={490 - 380 * starHead}
          r={8}
          fill="#FFFFFF"
          opacity={starHead > 0.04 && starHead < 0.99 ? 1 : 0}
        />
      </svg>

      <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 30, zIndex: 2 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 22, transform: `translateY(${floatY}px)` }}>
          <SparkMark delay={0} size={66} />
          <Entrance delay={4}>
            <div
              style={{
                padding: "9px 22px",
                borderRadius: 999,
                border: `1px solid ${theme.colors.border}`,
                background: "rgba(16, 16, 24, 0.85)",
                fontFamily: monoFont,
                fontSize: 16,
                letterSpacing: "0.18em",
                color: theme.colors.textDim,
              }}
            >
              SPOTIFY WALLPAPER SYNC · v1.0
            </div>
          </Entrance>
        </div>

        <div style={{ display: "flex", alignItems: "baseline", gap: 26, flexWrap: "wrap", justifyContent: "center" }}>
          <WordReveal
            text="Your desktop,"
            delay={10}
            per={5}
            style={{
              fontFamily: displayFont,
              fontStyle: "italic",
              fontWeight: 600,
              fontSize: 132,
              lineHeight: 1.0,
              color: theme.colors.text,
            }}
          />
          <span
            style={{
              position: "relative",
              display: "inline-block",
              fontFamily: displayFont,
              fontStyle: "italic",
              fontWeight: 600,
              fontSize: 132,
              lineHeight: 1.0,
              color: "#050507",
              padding: "4px 28px 10px",
              opacity: alivePill,
              transform: `scale(${interpolate(alivePill, [0, 1], [0.85, 1], {
                extrapolateLeft: "clamp",
                extrapolateRight: "clamp",
              })})`,
            }}
          >
            <span
              style={{
                position: "absolute",
                inset: 0,
                borderRadius: 24,
                background: theme.colors.primary,
                boxShadow: `0 0 60px ${theme.colors.glow}`,
                zIndex: -1,
              }}
            />
            alive.
          </span>
        </div>

        <Entrance delay={44}>
          <div
            style={{
              fontFamily: sansFont,
              fontSize: 28,
              color: theme.colors.textDim,
              letterSpacing: "0.01em",
            }}
          >
            60 FPS synced lyrics behind your Windows icons.
          </div>
        </Entrance>
      </div>
    </AbsoluteFill>
  );
};
