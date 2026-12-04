import React from "react";
import { AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import { loadFont as loadDisplay } from "@remotion/google-fonts/CormorantGaramond";
import { loadFont as loadSans } from "@remotion/google-fonts/Inter";
import { loadFont as loadMono } from "@remotion/google-fonts/JetBrainsMono";
import { Entrance } from "../components/Layers";
import { theme } from "../theme";

const { fontFamily: displayFont } = loadDisplay();
const { fontFamily: sansFont } = loadSans();
const { fontFamily: monoFont } = loadMono();

const LYRIC_WORDS = [
  { text: "Shooting", x: 320, y: 390, at: 35 },
  { text: "stars", x: 640, y: 295, at: 85 },
  { text: "trace", x: 960, y: 405, at: 135 },
  { text: "every", x: 740, y: 500, at: 185 },
  { text: "beat", x: 1090, y: 335, at: 235 },
];

export const DesktopDemoScene: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();

  const enterP = spring({ frame, fps, config: theme.spring.smooth });
  const exitP = interpolate(frame, [durationInFrames - 14, durationInFrames - 1], [0, 1], {
    easing: theme.ease.in,
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  // Gentle 3D camera drift across the monitor
  const rotY = interpolate(frame, [0, durationInFrames], [7, -5], {
    easing: theme.ease.inOut,
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const rotX = interpolate(frame, [0, durationInFrames], [4, 1], {
    easing: theme.ease.inOut,
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const zoom = interpolate(frame, [0, durationInFrames], [0.96, 1.04], {
    easing: theme.ease.inOut,
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  const islandP = spring({ frame: frame - 22, fps, config: theme.spring.bouncy });

  return (
    <AbsoluteFill
      style={{
        justifyContent: "center",
        alignItems: "center",
        opacity: enterP * (1 - exitP),
      }}
    >
      {/* Top Caption */}
      <Entrance delay={4} style={{ position: "absolute", top: 44, zIndex: 5 }}>
        <div
          style={{
            fontFamily: monoFont,
            fontSize: 16,
            letterSpacing: "0.2em",
            color: theme.colors.textDim,
          }}
        >
          EMBEDDED DIRECTLY IN WINDOWS PROGMAN / WORKERW
        </div>
      </Entrance>

      {/* 3D Perspective Desktop Monitor Mockup */}
      <div
        style={{
          width: 1420,
          height: 820,
          borderRadius: 28,
          overflow: "hidden",
          background: "#050508",
          border: `1.5px solid rgba(255,255,255,0.16)`,
          boxShadow: `0 60px 120px -20px rgba(0,0,0,0.85), 0 0 80px -20px ${theme.colors.glow}`,
          transform: `perspective(1800px) rotateX(${rotX}deg) rotateY(${rotY}deg) scale(${zoom * interpolate(enterP, [0, 1], [0.9, 1])})`,
          position: "relative",
        }}
      >
        {/* Subtle Album Wash Inside Desktop */}
        <div
          style={{
            position: "absolute",
            inset: 0,
            background: "radial-gradient(circle at 50% 45%, rgba(29,185,84,0.16), transparent 62%)",
          }}
        />

        {/* Desktop Icons Column (proves lyrics live BEHIND icons) */}
        <div
          style={{
            position: "absolute",
            left: 34,
            top: 38,
            display: "flex",
            flexDirection: "column",
            gap: 28,
            zIndex: 4,
          }}
        >
          {["This PC", "Spotify", "Chrome"].map((name, i) => (
            <div key={name} style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 6, opacity: 0.78 }}>
              <div
                style={{
                  width: 44,
                  height: 44,
                  borderRadius: 12,
                  background: i === 1 ? theme.colors.primary : "rgba(255,255,255,0.12)",
                  border: "1px solid rgba(255,255,255,0.18)",
                }}
              />
              <span style={{ fontFamily: sansFont, fontSize: 12, color: "#E4E4EA" }}>{name}</span>
            </div>
          ))}
        </div>

        {/* Centered Big Windows Clock */}
        <div
          style={{
            position: "absolute",
            top: 96,
            left: "50%",
            transform: "translateX(-50%)",
            textAlign: "center",
            opacity: 0.72,
          }}
        >
          <div style={{ fontFamily: sansFont, fontSize: 78, fontWeight: 300, lineHeight: 0.95, color: "#FFFFFF" }}>
            21:55
          </div>
          <div
            style={{
              marginTop: 6,
              fontFamily: monoFont,
              fontSize: 13,
              letterSpacing: "0.24em",
              color: "rgba(255,255,255,0.7)",
            }}
          >
            FRIDAY · DEC 4
          </div>
        </div>

        {/* Floating Top Media Island */}
        <div
          style={{
            position: "absolute",
            top: 22,
            left: "50%",
            transform: `translateX(-50%) scale(${islandP})`,
            opacity: islandP,
            padding: "10px 18px",
            borderRadius: 999,
            background: "rgba(12, 12, 16, 0.92)",
            border: "1px solid rgba(255,255,255,0.16)",
            display: "flex",
            alignItems: "center",
            gap: 14,
            zIndex: 5,
          }}
        >
          <div
            style={{
              width: 34,
              height: 34,
              borderRadius: 8,
              background: "linear-gradient(135deg, #1DB954, #0C4B24)",
            }}
          />
          <div>
            <div style={{ fontFamily: sansFont, fontSize: 13, fontWeight: 600, color: "#FFF" }}>From The Start</div>
            <div style={{ fontFamily: sansFont, fontSize: 11, color: theme.colors.textDim }}>Laufey · SYNCED</div>
          </div>
        </div>

        {/* Live Shooting Stars + Popping Lyrics SVG & Type Layer */}
        <svg width={1420} height={820} style={{ position: "absolute", inset: 0, zIndex: 2 }}>
          {LYRIC_WORDS.map((w, idx) => {
            if (idx === 0) return null;
            const prev = LYRIC_WORDS[idx - 1];
            const dur = 26;
            const start = w.at - dur;
            const p = interpolate(frame, [start, w.at], [0, 1], {
              easing: theme.ease.out,
              extrapolateLeft: "clamp",
              extrapolateRight: "clamp",
            });
            const after = frame - w.at;
            const decay = after <= 0 ? 1 : Math.max(0, 1 - after / 55);
            if (frame < start || decay <= 0.01) return null;
            const hx = prev.x + (w.x - prev.x) * p;
            const hy = prev.y - 34 + (w.y - prev.y) * p;
            const tx = prev.x + (w.x - prev.x) * Math.max(0, p - 0.35);
            const ty = prev.y - 34 + (w.y - prev.y) * Math.max(0, p - 0.35);
            return (
              <g key={w.text} opacity={decay}>
                <line
                  x1={tx}
                  y1={ty}
                  x2={hx}
                  y2={hy}
                  stroke={theme.colors.primary}
                  strokeWidth={3}
                  strokeLinecap="round"
                />
                {after <= 10 && <circle cx={hx} cy={hy} r={5} fill="#FFFFFF" />}
              </g>
            );
          })}
        </svg>

        {LYRIC_WORDS.map((w) => {
          const wp = spring({ frame: frame - w.at, fps, config: theme.spring.snappy });
          const fadeOut = interpolate(frame, [w.at + 60, w.at + 95], [1, 0], {
            extrapolateLeft: "clamp",
            extrapolateRight: "clamp",
          });
          if (frame < w.at - 2 || fadeOut <= 0.01) return null;
          return (
            <div
              key={w.text}
              style={{
                position: "absolute",
                left: w.x,
                top: w.y,
                transform: `translate(-50%, -50%) scale(${interpolate(wp, [0, 1], [0.75, 1.15])})`,
                opacity: wp * fadeOut,
                fontFamily: displayFont,
                fontStyle: "italic",
                fontWeight: 600,
                fontSize: 64,
                color: "#FFFFFF",
                textShadow: `0 0 28px ${theme.colors.glow}`,
                zIndex: 3,
              }}
            >
              {w.text}
            </div>
          );
        })}

        {/* Bottom-left Now Playing Pill */}
        <div
          style={{
            position: "absolute",
            left: 28,
            bottom: 28,
            padding: "8px 16px",
            borderRadius: 999,
            background: "rgba(12, 12, 16, 0.88)",
            border: "1px solid rgba(255,255,255,0.14)",
            display: "flex",
            alignItems: "center",
            gap: 10,
            zIndex: 4,
          }}
        >
          <div style={{ display: "flex", gap: 3, alignItems: "flex-end", height: 14 }}>
            {[0, 1, 2].map((b) => (
              <div
                key={b}
                style={{
                  width: 3,
                  height: 5 + Math.abs(Math.sin(frame * 0.24 + b * 1.1)) * 9,
                  borderRadius: 99,
                  background: theme.colors.primary,
                }}
              />
            ))}
          </div>
          <span style={{ fontFamily: sansFont, fontSize: 13, color: "#FFF", fontWeight: 600 }}>From The Start</span>
          <span
            style={{
              fontFamily: monoFont,
              fontSize: 10,
              padding: "2px 8px",
              borderRadius: 999,
              background: "rgba(255,255,255,0.14)",
              color: "#FFF",
            }}
          >
            SYNCED
          </span>
        </div>

        {/* Bottom Windows Taskbar Hint */}
        <div
          style={{
            position: "absolute",
            bottom: 0,
            left: 0,
            right: 0,
            height: 36,
            background: "rgba(10, 10, 14, 0.78)",
            borderTop: "1px solid rgba(255,255,255,0.08)",
            display: "flex",
            justifyContent: "center",
            alignItems: "center",
            gap: 10,
            zIndex: 5,
          }}
        >
          {Array.from({ length: 5 }).map((_, i) => (
            <div
              key={i}
              style={{
                width: 18,
                height: 18,
                borderRadius: 5,
                background: i === 2 ? theme.colors.primary : "rgba(255,255,255,0.22)",
              }}
            />
          ))}
        </div>
      </div>
    </AbsoluteFill>
  );
};
