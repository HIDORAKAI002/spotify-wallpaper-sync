import React from "react";
import { AbsoluteFill, interpolate, spring } from "remotion";
import { theme } from "../theme";
import { hexToRgba } from "../utils/colors";
import { useSceneProgress } from "../hooks/useSceneProgress";
import { CinematicCamera, ParallaxPlane } from "../components/CinematicCamera";
import { MaskedWordReveal } from "../components/KineticTypography";
import { WasapiSpectrum } from "../components/MotionGraphics";
import { AtmosphericStage } from "../components/LightingEffects";
import { OpticalFlash } from "../components/Transitions";

const PIPELINES = [
  {
    code: "MOD 01 // MEDIA TRACKING",
    title: "3-Layer Resilient Sync",
    accent: theme.colors.ultraviolet,
    nodes: [
      "WinRT GSMTC (1.2s non-blocking poll)",
      "Chrome/Edge Extension (navigator.mediaSession)",
      "CoreAudio Probe + iTunes 600px Cover Fallback",
    ],
  },
  {
    code: "MOD 02 // REAL-TIME TRANSPORT",
    title: "aiohttp + LRCLIB Engine",
    accent: theme.colors.cobalt,
    nodes: [
      "~30Hz WebSocket broadcast (:8787)",
      "Enhanced <mm:ss.xx> & proportional LRC parser",
      "Per-track sync offsets + GitHub Releases updater",
    ],
  },
  {
    code: "MOD 03 // NATIVE HOSTING",
    title: "Win32 WorkerW + WASAPI",
    accent: theme.colors.turquoise,
    nodes: [
      "Progman / WorkerW SetParent behind desktop icons",
      "DesktopMouseBridge click & drag pass-through",
      "pyaudiowpatch Loopback FFT (zero microphone)",
    ],
  },
];

export const EngineeringScene: React.FC = () => {
  const { frame, fps, durationInFrames, scaleFactor, beat } = useSceneProgress();

  // Precision orbital camera + rapid rush-in into Hero explosion at end
  const camSpec = {
    scale: [
      { frame: 0, value: 0.9 },
      { frame: 24, value: 1.0, easing: theme.ease.expoOut },
      { frame: 132, value: 1.03, easing: theme.ease.quartOut },
      { frame: durationInFrames, value: 1.48, easing: theme.ease.expoIn },
    ],
    rotateX: [
      { frame: 0, value: 7 },
      { frame: 26, value: 1.5, easing: theme.ease.expoOut },
      { frame: 130, value: 0 },
    ],
    rotateY: [
      { frame: 0, value: -6 },
      { frame: 45, value: 1.5, easing: theme.ease.expoInOut },
      { frame: 130, value: 4.5, easing: theme.ease.quartOut },
    ],
  };

  // Animated data-flow dash offset
  const pulsePos = interpolate(frame, [10, durationInFrames - 10], [0, 1], {
    easing: theme.ease.quartOut,
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  // Tabular counter progress (real codebase numbers!)
  const numProg = interpolate(frame, [14, 72], [0, 1], {
    easing: theme.ease.expoOut,
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  const gridSize = 68 * scaleFactor;

  return (
    <AbsoluteFill style={{ backgroundColor: theme.colors.slateDeep }}>
      <AtmosphericStage
        baseColor={theme.colors.slateDeep}
        keyLightColor={theme.colors.ultraviolet}
        rimLightColor={theme.colors.cobalt}
        intensity={0.9 + beat * 0.2}
      />

      {/* Precision blueprint hairline grid */}
      <AbsoluteFill
        style={{
          backgroundImage: `
            linear-gradient(to right, rgba(166, 108, 255, 0.06) 1px, transparent 1px),
            linear-gradient(to bottom, rgba(55, 107, 255, 0.06) 1px, transparent 1px)
          `,
          backgroundSize: `${gridSize}px ${gridSize}px`,
          pointerEvents: "none",
        }}
      />

      <CinematicCamera spec={camSpec} perspectivePx={3000}>
        <ParallaxPlane
          depth={1.0}
          style={{
            padding: `${74 * scaleFactor}px ${110 * scaleFactor}px`,
            display: "flex",
            flexDirection: "column",
            justifyContent: "space-between",
          }}
        >
          {/* Header + Verified Technical Counters */}
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "flex-end",
              gap: 36 * scaleFactor,
            }}
          >
            <div style={{ display: "flex", flexDirection: "column", gap: 12 * scaleFactor }}>
              <span
                style={{
                  fontFamily: theme.fonts.mono,
                  fontSize: 16 * scaleFactor,
                  letterSpacing: "0.2em",
                  color: theme.colors.ultraviolet,
                }}
              >
                05 // SYSTEM ARCHITECTURE · ZERO INVENTED BENCHMARKS
              </span>
              <div
                style={{
                  fontFamily: theme.fonts.sans,
                  fontSize: 82 * scaleFactor,
                  fontWeight: 900,
                  lineHeight: 0.94,
                  letterSpacing: "-0.04em",
                  color: theme.colors.warmWhite,
                }}
              >
                <MaskedWordReveal
                  text="BUILT TO SELF-HEAL."
                  accentWord="SELF-HEAL."
                  accentColor={theme.colors.cobalt}
                  delay={6}
                  stagger={4}
                />
              </div>
            </div>

            {/* Real codebase telemetry parameters with tabular-nums */}
            <div
              style={{
                display: "flex",
                gap: 36 * scaleFactor,
                padding: `${20 * scaleFactor}px ${30 * scaleFactor}px`,
                borderRadius: 18 * scaleFactor,
                background: "rgba(12, 14, 22, 0.9)",
                border: `1px solid ${hexToRgba(theme.colors.ultraviolet, 0.35)}`,
                fontVariantNumeric: "tabular-nums",
              }}
            >
              {[
                { val: `${Math.round(120 * numProg)}ms`, label: "Media Poll" },
                { val: `${Math.round(30 * numProg)}Hz`, label: "WS Stream" },
                { val: `${Math.max(1, Math.round(3 * numProg))} Layers`, label: "Media Fallback" },
                { val: `${Math.round(60 * numProg)} FPS`, label: "HTML5 Canvas" },
              ].map((stat) => (
                <div key={stat.label} style={{ display: "flex", flexDirection: "column", gap: 4 * scaleFactor }}>
                  <span
                    style={{
                      fontFamily: theme.fonts.mono,
                      fontSize: 34 * scaleFactor,
                      fontWeight: 700,
                      color: theme.colors.warmWhite,
                    }}
                  >
                    {stat.val}
                  </span>
                  <span
                    style={{
                      fontFamily: theme.fonts.mono,
                      fontSize: 12 * scaleFactor,
                      letterSpacing: "0.1em",
                      color: theme.colors.ultraviolet,
                      textTransform: "uppercase",
                    }}
                  >
                    {stat.label}
                  </span>
                </div>
              ))}
            </div>
          </div>

          {/* Schematic Signal Flow Diagram + 3 Real Module Pillars */}
          <div style={{ position: "relative" }}>
            {/* Animated Signal Spine SVG behind cards */}
            <svg
              width={1700 * scaleFactor}
              height={40 * scaleFactor}
              viewBox="0 0 1700 40"
              style={{
                position: "absolute",
                top: -28 * scaleFactor,
                left: 0,
                width: "100%",
                pointerEvents: "none",
              }}
            >
              <line
                x1="120"
                y1="20"
                x2="1580"
                y2="20"
                stroke={hexToRgba(theme.colors.ultraviolet, 0.3)}
                strokeWidth="2"
                strokeDasharray="10 8"
              />
              <circle
                cx={120 + (1580 - 120) * ((pulsePos * 2.2) % 1)}
                cy="20"
                r="7"
                fill={theme.colors.turquoise}
              />
            </svg>

            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(3, 1fr)",
                gap: 28 * scaleFactor,
              }}
            >
              {PIPELINES.map((pipe, idx) => {
                const csp = spring({
                  frame: frame - 18 - idx * 8,
                  fps,
                  config: theme.spring.editorial,
                });
                return (
                  <div
                    key={pipe.code}
                    style={{
                      opacity: csp,
                      transform: `translateY(${(1 - csp) * 30 * scaleFactor}px)`,
                      padding: `${30 * scaleFactor}px`,
                      borderRadius: 20 * scaleFactor,
                      background: "rgba(14, 17, 26, 0.92)",
                      border: `1.5px solid ${hexToRgba(pipe.accent, 0.4)}`,
                      display: "flex",
                      flexDirection: "column",
                      gap: 16 * scaleFactor,
                    }}
                  >
                    <span
                      style={{
                        fontFamily: theme.fonts.mono,
                        fontSize: 13 * scaleFactor,
                        letterSpacing: "0.14em",
                        color: pipe.accent,
                      }}
                    >
                      {pipe.code}
                    </span>

                    <div
                      style={{
                        fontFamily: theme.fonts.sans,
                        fontSize: 30 * scaleFactor,
                        fontWeight: 700,
                        color: theme.colors.warmWhite,
                        letterSpacing: "-0.02em",
                      }}
                    >
                      {pipe.title}
                    </div>

                    <div
                      style={{
                        display: "flex",
                        flexDirection: "column",
                        gap: 10 * scaleFactor,
                        borderTop: "1px solid rgba(255,255,255,0.08)",
                        paddingTop: 14 * scaleFactor,
                      }}
                    >
                      {pipe.nodes.map((node) => (
                        <div
                          key={node}
                          style={{
                            display: "flex",
                            alignItems: "center",
                            gap: 10 * scaleFactor,
                            fontFamily: theme.fonts.sans,
                            fontSize: 17 * scaleFactor,
                            color: "#c6c8d4",
                          }}
                        >
                          <span
                            style={{
                              width: 7 * scaleFactor,
                              height: 7 * scaleFactor,
                              borderRadius: "50%",
                              background: pipe.accent,
                              flexShrink: 0,
                            }}
                          />
                          {node}
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Live Bottom Audio Telemetry Band */}
          <div
            style={{
              padding: `${20 * scaleFactor}px ${30 * scaleFactor}px`,
              borderRadius: 18 * scaleFactor,
              background: "rgba(10, 12, 18, 0.9)",
              border: `1px solid ${hexToRgba(theme.colors.cobalt, 0.35)}`,
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 36 * scaleFactor,
            }}
          >
            <div style={{ display: "flex", flexDirection: "column", gap: 4 * scaleFactor }}>
              <span
                style={{
                  fontFamily: theme.fonts.mono,
                  fontSize: 13 * scaleFactor,
                  letterSpacing: "0.15em",
                  color: theme.colors.turquoise,
                }}
              >
                AUDIO_ANALYZER.PY · WASAPI LOOPBACK
              </span>
              <span
                style={{
                  fontFamily: theme.fonts.sans,
                  fontSize: 20 * scaleFactor,
                  fontWeight: 600,
                  color: theme.colors.warmWhite,
                }}
              >
                Bass · Mids · Highs · Spectral Centroid · Beat Impulses
              </span>
            </div>

            <WasapiSpectrum
              bars={32}
              widthPx={840 * scaleFactor}
              heightPx={74 * scaleFactor}
              primaryColor={theme.colors.ultraviolet}
              secondaryColor={theme.colors.turquoise}
            />
          </div>
        </ParallaxPlane>
      </CinematicCamera>

      <OpticalFlash triggerFrame={0} peakOpacity={0.45} decayFrames={8} color={theme.colors.ultraviolet} />
    </AbsoluteFill>
  );
};
