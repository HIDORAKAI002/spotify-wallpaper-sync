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

export const CtaScene: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const btnP = spring({ frame: frame - 26, fps, config: theme.spring.bouncy });
  const breathe = 1 + Math.sin(frame / 22) * 0.014;

  return (
    <AbsoluteFill
      style={{
        justifyContent: "center",
        alignItems: "center",
        padding: 96,
      }}
    >
      <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 28 }}>
        <SparkMark delay={0} size={76} />

        <WordReveal
          text="Install in one command."
          delay={6}
          per={4}
          style={{
            fontFamily: displayFont,
            fontStyle: "italic",
            fontWeight: 600,
            fontSize: 92,
            color: theme.colors.text,
            justifyContent: "center",
          }}
        />

        <Entrance delay={18}>
          <div
            style={{
              padding: "18px 34px",
              borderRadius: 16,
              background: "rgba(16, 16, 24, 0.9)",
              border: `1px solid ${theme.colors.border}`,
              fontFamily: monoFont,
              fontSize: 22,
              color: theme.colors.text,
              boxShadow: `0 24px 60px -16px ${theme.colors.glow}`,
            }}
          >
            spotifysync --wallpaper
          </div>
        </Entrance>

        <div
          style={{
            marginTop: 8,
            padding: "16px 38px",
            borderRadius: 999,
            background: theme.colors.primary,
            color: "#050507",
            fontFamily: sansFont,
            fontSize: 24,
            fontWeight: 700,
            opacity: btnP,
            transform: `scale(${interpolate(btnP, [0, 1], [0.88, 1], {
              extrapolateLeft: "clamp",
              extrapolateRight: "clamp",
            }) * breathe})`,
          }}
        >
          github.com/HIDORAKAI002/spotify-wallpaper-sync
        </div>
      </div>
    </AbsoluteFill>
  );
};
