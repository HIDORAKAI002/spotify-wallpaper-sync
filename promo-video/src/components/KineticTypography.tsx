import React from "react";
import { interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import { theme } from "../theme";

interface MaskedRevealProps {
  text: string;
  delay?: number;
  stagger?: number;
  style?: React.CSSProperties;
  accentWord?: string;
  accentColor?: string;
  direction?: "up" | "down";
}

/**
 * Split-mask architectural word reveal (words clip cleanly out of baseline aperture).
 */
export const MaskedWordReveal: React.FC<MaskedRevealProps> = ({
  text,
  delay = 0,
  stagger = 4,
  style,
  accentWord,
  accentColor = theme.colors.acidLime,
  direction = "up",
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const words = text.split(" ");

  return (
    <div
      style={{
        display: "flex",
        flexWrap: "wrap",
        columnGap: "0.28em",
        rowGap: "0.06em",
        ...style,
      }}
    >
      {words.map((word, idx) => {
        const p = spring({
          frame: frame - delay - idx * stagger,
          fps,
          config: theme.spring.editorial,
        });
        const translatePct = (1 - p) * (direction === "up" ? 115 : -115);
        const rotateDeg = (1 - p) * (direction === "up" ? 6 : -6);
        const isAccent = accentWord && word.toLowerCase().includes(accentWord.toLowerCase());

        return (
          <span
            key={`${word}-${idx}`}
            style={{
              display: "inline-block",
              overflow: "hidden",
              padding: "0.18em 0.06em",
              margin: "-0.18em -0.06em",
            }}
          >
            <span
              style={{
                display: "inline-block",
                transform: `translateY(${translatePct}%) rotate(${rotateDeg}deg)`,
                opacity: interpolate(p, [0, 0.25, 1], [0, 1, 1], {
                  extrapolateLeft: "clamp",
                  extrapolateRight: "clamp",
                }),
                color: isAccent ? accentColor : undefined,
                fontStyle: isAccent ? "italic" : undefined,
              }}
            >
              {word}
            </span>
          </span>
        );
      })}
    </div>
  );
};

interface KineticCharsProps {
  text: string;
  delay?: number;
  stagger?: number;
  trackingFrom?: number;
  trackingTo?: number;
  style?: React.CSSProperties;
}

/**
 * Character-by-character staggered explosion with animated tracking expansion/compression.
 */
export const KineticChars: React.FC<KineticCharsProps> = ({
  text,
  delay = 0,
  stagger = 1.5,
  trackingFrom = 0.22,
  trackingTo = -0.03,
  style,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const trackProgress = interpolate(frame - delay, [0, 26], [0, 1], {
    easing: theme.ease.expoOut,
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const tracking = interpolate(trackProgress, [0, 1], [trackingFrom, trackingTo], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  return (
    <span
      style={{
        display: "inline-flex",
        letterSpacing: `${tracking}em`,
        ...style,
      }}
    >
      {text.split("").map((ch, i) => {
        const p = spring({
          frame: frame - delay - i * stagger,
          fps,
          config: theme.spring.impact,
        });
        const y = (1 - p) * 38;
        const scale = 0.72 + p * 0.28;
        return (
          <span
            key={i}
            style={{
              display: "inline-block",
              transform: `translateY(${y}px) scale(${scale})`,
              opacity: p,
              whiteSpace: ch === " " ? "pre" : undefined,
            }}
          >
            {ch}
          </span>
        );
      })}
    </span>
  );
};
