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
import { Entrance, SparkMark, WordReveal } from "../components/Layers";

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

export const CtaScene: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();

  const ctaSpring = spring({
    frame: frame - 52,
    fps,
    config: theme.spring.bouncy,
  });
  const ctaScale = 0.92 + ctaSpring * 0.08;
  const ctaOpacity = interpolate(frame, [50, 68], [0, 1], {
    easing: theme.ease.out,
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  // Subtle idle breathing on hero CTA button
  const breathe =
    frame > 75 ? 1 + Math.sin((frame - 75) * 0.06) * 0.015 : 1;

  // Smooth end fade-out for clean loop/ending
  const endFade = interpolate(
    frame,
    [durationInFrames - 22, durationInFrames],
    [1, 0],
    {
      easing: theme.ease.in,
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
    }
  );

  return (
    <AbsoluteFill
      style={{
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        padding: "80px 120px",
        gap: 32,
        opacity: endFade,
      }}
    >
      <SparkMark delay={4} size={76} />

      <div
        style={{
          fontFamily: displayFont,
          fontSize: 94,
          lineHeight: 0.95,
          textAlign: "center",
          color: theme.colors.text,
          letterSpacing: "-0.02em",
        }}
      >
        <WordReveal text="Install in one command." delay={12} per={6} />
      </div>

      {/* Terminal command bar */}
      <Entrance delay={34}>
        <div
          style={{
            padding: "20px 32px",
            borderRadius: 16,
            background: "rgba(16, 16, 24, 0.92)",
            border: `1px solid ${theme.colors.border}`,
            boxShadow: "0 20px 60px rgba(0,0,0,0.6)",
            display: "flex",
            alignItems: "center",
            gap: 16,
            maxWidth: 1280,
          }}
        >
          <span
            style={{
              fontFamily: monoFont,
              fontSize: 18,
              color: theme.colors.primary,
              fontWeight: 700,
            }}
          >
            PS&gt;
          </span>
          <span
            style={{
              fontFamily: monoFont,
              fontSize: 17,
              color: theme.colors.text,
              letterSpacing: "-0.01em",
            }}
          >
            irm https://raw.githubusercontent.com/HIDORAKAI002/spotify-wallpaper-sync/main/installer/install.ps1 | iex
          </span>
        </div>
      </Entrance>

      {/* Single glowing hero CTA pill */}
      <div
        style={{
          opacity: ctaOpacity,
          transform: `scale(${ctaScale * breathe})`,
          marginTop: 8,
          display: "flex",
          alignItems: "center",
          gap: 18,
        }}
      >
        <div
          style={{
            padding: "18px 38px",
            borderRadius: 999,
            background: theme.colors.primary,
            color: "#050706",
            fontFamily: sansFont,
            fontSize: 22,
            fontWeight: 700,
            letterSpacing: "-0.01em",
            boxShadow: `0 0 42px ${theme.colors.glow}`,
          }}
        >
          spotifysync --wallpaper
        </div>
        <div
          style={{
            padding: "18px 28px",
            borderRadius: 999,
            background: "rgba(255,255,255,0.05)",
            border: `1px solid ${theme.colors.border}`,
            color: theme.colors.textDim,
            fontFamily: monoFont,
            fontSize: 17,
          }}
        >
          Windows 10 / 11 · Open Source
        </div>
      </div>
    </AbsoluteFill>
  );
};
