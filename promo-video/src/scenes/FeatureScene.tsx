import React from "react";
import { AbsoluteFill, interpolate, spring } from "remotion";
import { theme } from "../theme";
import { hexToRgba } from "../utils/colors";
import { useSceneProgress } from "../hooks/useSceneProgress";
import { CinematicCamera } from "../components/CinematicCamera";
import { MaskedWordReveal } from "../components/KineticTypography";
import { WasapiSpectrum } from "../components/MotionGraphics";
import { AtmosphericStage } from "../components/LightingEffects";
import { GtaThreePhaseWipe, OpticalFlash } from "../components/Transitions";

export const FeatureScene: React.FC = () => {
  const { frame, fps, durationInFrames, scaleFactor, beat } = useSceneProgress();

  // 4 distinct 45-frame (1.5s) micro-chapters synced to 120 BPM drop
  const segment = frame < 45 ? 0 : frame < 90 ? 1 : frame < 135 ? 2 : 3;
  const localF = frame - segment * 45;

  const accents = [
    theme.colors.acidLime,
    theme.colors.crimson,
    theme.colors.amber,
    theme.colors.turquoise,
  ];
  const activeAccent = accents[segment];

  const camSpec = {
    scale: [
      { frame: 0, value: 1.08 },
      { frame: 10, value: 1.0, easing: theme.ease.expoOut },
      { frame: 44, value: 1.03 },
      { frame: 55, value: 1.0, easing: theme.ease.expoOut },
      { frame: 89, value: 1.03 },
      { frame: 100, value: 1.0, easing: theme.ease.expoOut },
      { frame: 134, value: 1.03 },
      { frame: 145, value: 1.0, easing: theme.ease.expoOut },
      { frame: durationInFrames, value: 1.12, easing: theme.ease.expoIn },
    ],
    rotateZ: [
      { frame: 0, value: -1.5 },
      { frame: 12, value: 0, easing: theme.ease.expoOut },
      { frame: 45, value: 1.4 },
      { frame: 56, value: 0, easing: theme.ease.expoOut },
      { frame: 90, value: -1.2 },
      { frame: 102, value: 0, easing: theme.ease.expoOut },
    ],
    shakeAmplitude: 10,
    shakeStartFrame: segment * 45,
    shakeDecayFrames: 9,
  };

  const enterSp = spring({ frame: localF, fps, config: theme.spring.impact });

  return (
    <AbsoluteFill style={{ backgroundColor: theme.colors.charcoal }}>
      <AtmosphericStage
        baseColor={theme.colors.charcoal}
        keyLightColor={activeAccent}
        rimLightColor={segment === 2 ? theme.colors.cobalt : theme.colors.ultraviolet}
        intensity={0.95 + beat * 0.25}
      />

      <CinematicCamera spec={camSpec}>
        {/* Top live chapter bar */}
        <div
          style={{
            position: "absolute",
            top: 72 * scaleFactor,
            left: 110 * scaleFactor,
            right: 110 * scaleFactor,
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
          }}
        >
          <span
            style={{
              fontFamily: theme.fonts.mono,
              fontSize: 16 * scaleFactor,
              letterSpacing: "0.2em",
              color: activeAccent,
              fontWeight: 700,
            }}
          >
            04 // FEATURE EXPLOSION · BEAT 0{segment + 1}/04
          </span>

          <div style={{ display: "flex", gap: 10 * scaleFactor }}>
            {[0, 1, 2, 3].map((i) => (
              <div
                key={i}
                style={{
                  width: (i === segment ? 56 : 18) * scaleFactor,
                  height: 6 * scaleFactor,
                  borderRadius: 99,
                  background: i === segment ? activeAccent : "rgba(255,255,255,0.22)",
                }}
              />
            ))}
          </div>
        </div>

        {/* FEATURE 1 (f0-45): 5 LIVE CANVAS EFFECTS */}
        {segment === 0 && (
          <AbsoluteFill
            style={{
              padding: `${160 * scaleFactor}px ${110 * scaleFactor}px ${90 * scaleFactor}px`,
              display: "flex",
              flexDirection: "column",
              justifyContent: "space-between",
            }}
          >
            <div
              style={{
                fontFamily: theme.fonts.sans,
                fontSize: 96 * scaleFactor,
                fontWeight: 900,
                lineHeight: 0.92,
                letterSpacing: "-0.04em",
                color: theme.colors.warmWhite,
              }}
            >
              <MaskedWordReveal
                text="FIVE 60-FPS ENGINES"
                accentWord="FIVE"
                accentColor={theme.colors.acidLime}
                delay={1}
                stagger={3}
              />
            </div>

            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(5, 1fr)",
                gap: 20 * scaleFactor,
                height: 490 * scaleFactor,
              }}
            >
              {[
                { name: "Shooting Star", sub: "Vector comet trails" },
                { name: "Constellation", sub: "Linked anchor nodes" },
                { name: "Beat Pulse", sub: "Audio ripple rings" },
                { name: "Minimal Drift", sub: "Pure editorial type" },
                { name: "ASCII Rain", sub: ". : · ∶ ✦ + * matrix" },
              ].map((fx, idx) => {
                const stSp = spring({
                  frame: localF - idx * 4,
                  fps,
                  config: theme.spring.snappy,
                });
                return (
                  <div
                    key={fx.name}
                    style={{
                      opacity: stSp,
                      transform: `translateY(${(1 - stSp) * 44 * scaleFactor}px) scale(${0.92 + stSp * 0.08})`,
                      borderRadius: 20 * scaleFactor,
                      background: "rgba(20, 22, 28, 0.88)",
                      border: `1.5px solid ${
                        idx === 0 ? theme.colors.acidLime : "rgba(255,255,255,0.12)"
                      }`,
                      padding: `${26 * scaleFactor}px`,
                      display: "flex",
                      flexDirection: "column",
                      justifyContent: "space-between",
                      position: "relative",
                      overflow: "hidden",
                    }}
                  >
                    <span
                      style={{
                        fontFamily: theme.fonts.mono,
                        fontSize: 14 * scaleFactor,
                        color: theme.colors.acidLime,
                      }}
                    >
                      FX 0{idx + 1}
                    </span>

                    {/* Unique mini preview per effect */}
                    <div
                      style={{
                        height: 220 * scaleFactor,
                        position: "relative",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                      }}
                    >
                      {idx === 0 && (() => {
                        const starProg = interpolate(localF, [2, 34], [0, 1], {
                          easing: theme.ease.expoOut,
                          extrapolateLeft: "clamp",
                          extrapolateRight: "clamp",
                        });
                        const sx = 24 + starProg * 144;
                        const sy = 114 - starProg * 78;
                        return (
                          <svg width={190 * scaleFactor} height={140 * scaleFactor} viewBox="0 0 190 140">
                            <defs>
                              <linearGradient id="fxStarBeam" x1="0%" y1="100%" x2="100%" y2="0%">
                                <stop offset="0%" stopColor="transparent" />
                                <stop offset="45%" stopColor={theme.colors.acidLime} />
                                <stop offset="100%" stopColor="#FFFFFF" />
                              </linearGradient>
                            </defs>
                            <line
                              x1={24}
                              y1={114}
                              x2={sx}
                              y2={sy}
                              stroke="url(#fxStarBeam)"
                              strokeWidth="3.5"
                              strokeLinecap="round"
                            />
                            <g transform={`translate(${sx} ${sy})`}>
                              <path
                                d="M0 -13 L3.2 -3.2 L13 0 L3.2 3.2 L0 13 L-3.2 3.2 L-13 0 L-3.2 -3.2 Z"
                                fill="#FFFFFF"
                              />
                            </g>
                          </svg>
                        );
                      })()}
                      {idx === 1 && (
                        <svg width={180 * scaleFactor} height={140 * scaleFactor} viewBox="0 0 180 140">
                          <polyline
                            points="25,110 78,42 132,88 158,32"
                            fill="none"
                            stroke={theme.colors.acidLime}
                            strokeWidth="2.5"
                          />
                          {[
                            [25, 110],
                            [78, 42],
                            [132, 88],
                            [158, 32],
                          ].map(([cx, cy], n) => (
                            <circle key={n} cx={cx} cy={cy} r="5.5" fill={theme.colors.warmWhite} />
                          ))}
                        </svg>
                      )}
                      {idx === 2 && (
                        <WasapiSpectrum
                          bars={14}
                          widthPx={210 * scaleFactor}
                          heightPx={130 * scaleFactor}
                          primaryColor={theme.colors.acidLime}
                          secondaryColor={theme.colors.cobalt}
                        />
                      )}
                      {idx === 3 && (
                        <span
                          style={{
                            fontFamily: theme.fonts.displayItalic,
                            fontSize: 48 * scaleFactor,
                            color: theme.colors.warmWhite,
                            transform: `translateY(${Math.sin(localF * 0.14) * -12 * scaleFactor}px)`,
                          }}
                        >
                          Drift
                        </span>
                      )}
                      {idx === 4 && (
                        <div
                          style={{
                            fontFamily: theme.fonts.mono,
                            fontSize: 22 * scaleFactor,
                            color: theme.colors.acidLime,
                            letterSpacing: "0.35em",
                            textAlign: "center",
                            lineHeight: 1.5,
                          }}
                        >
                          . : ✦ *<br />∶ + · ✦
                        </div>
                      )}
                    </div>

                    <div>
                      <div
                        style={{
                          fontFamily: theme.fonts.sans,
                          fontSize: 24 * scaleFactor,
                          fontWeight: 700,
                          color: theme.colors.warmWhite,
                        }}
                      >
                        {fx.name}
                      </div>
                      <div
                        style={{
                          fontFamily: theme.fonts.sans,
                          fontSize: 15 * scaleFactor,
                          color: theme.colors.textMuted,
                          marginTop: 4 * scaleFactor,
                        }}
                      >
                        {fx.sub}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </AbsoluteFill>
        )}

        {/* FEATURE 2 (f45-90): CHAT MODE + DISPLAY OPTIONS + COMMAND PALETTE */}
        {segment === 1 && (
          <AbsoluteFill
            style={{
              padding: `${160 * scaleFactor}px ${110 * scaleFactor}px ${90 * scaleFactor}px`,
              display: "grid",
              gridTemplateColumns: "1.1fr 0.9fr",
              gap: 64 * scaleFactor,
              alignItems: "center",
            }}
          >
            <div style={{ display: "flex", flexDirection: "column", gap: 26 * scaleFactor }}>
              <div
                style={{
                  fontFamily: theme.fonts.sans,
                  fontSize: 92 * scaleFactor,
                  fontWeight: 900,
                  lineHeight: 0.94,
                  letterSpacing: "-0.04em",
                  color: theme.colors.warmWhite,
                }}
              >
                <MaskedWordReveal
                  text="WORD. PHRASE. CHAT BUBBLES."
                  accentWord="CHAT"
                  accentColor={theme.colors.crimson}
                  delay={1}
                  stagger={3}
                />
              </div>

              <div
                style={{
                  fontFamily: theme.fonts.sans,
                  fontSize: 28 * scaleFactor,
                  color: theme.colors.textMuted,
                  lineHeight: 1.38,
                }}
              >
                Switch display modes on the fly, trigger / or Ctrl+K Command Palette,
                or add keyword-matched lyric highlights &amp; edge lighting.
              </div>

              {/* Command Palette replica matching .cmd-palette */}
              <div
                style={{
                  padding: `${20 * scaleFactor}px ${26 * scaleFactor}px`,
                  borderRadius: 16 * scaleFactor,
                  background: "rgba(6, 6, 9, 0.95)",
                  border: `1.5px solid ${theme.colors.crimson}`,
                  fontFamily: theme.fonts.mono,
                  fontSize: 22 * scaleFactor,
                  color: theme.colors.warmWhite,
                  transform: `translateY(${(1 - enterSp) * 20 * scaleFactor}px)`,
                }}
              >
                <span style={{ color: theme.colors.crimson, fontWeight: 700 }}>&gt; </span>
                mode chat · edge rgb · emoji color
              </div>
            </div>

            {/* Real .lyric-chat alternating conversation stack */}
            <div
              style={{
                padding: `${36 * scaleFactor}px`,
                borderRadius: 28 * scaleFactor,
                background: "rgba(18, 18, 26, 0.85)",
                border: `1px solid rgba(255,255,255,0.12)`,
                display: "flex",
                flexDirection: "column",
                gap: 18 * scaleFactor,
              }}
            >
              {[
                { text: "The city is my church", reply: false, delay: 4 },
                { text: "It wraps me in the sparkling twilight", reply: true, delay: 11 },
                { text: "Waiting in a car  ✦", reply: false, delay: 18 },
                { text: "Waiting for the ride in the dark", reply: true, delay: 25 },
              ].map((msg, i) => {
                const msp = spring({
                  frame: localF - msg.delay,
                  fps,
                  config: theme.spring.snappy,
                });
                return (
                  <div
                    key={i}
                    style={{
                      alignSelf: msg.reply ? "flex-end" : "flex-start",
                      maxWidth: "82%",
                      padding: `${16 * scaleFactor}px ${24 * scaleFactor}px`,
                      borderRadius: msg.reply
                        ? `${22 * scaleFactor}px ${22 * scaleFactor}px ${4 * scaleFactor}px ${22 * scaleFactor}px`
                        : `${22 * scaleFactor}px ${22 * scaleFactor}px ${22 * scaleFactor}px ${4 * scaleFactor}px`,
                      background: msg.reply
                        ? hexToRgba(theme.colors.crimson, 0.24)
                        : "rgba(30, 32, 42, 0.9)",
                      border: `1px solid ${
                        msg.reply ? theme.colors.crimson : "rgba(255,255,255,0.14)"
                      }`,
                      fontFamily: theme.fonts.displayItalic,
                      fontSize: 32 * scaleFactor,
                      color: theme.colors.warmWhite,
                      opacity: msp,
                      transform: `translateY(${(1 - msp) * 20 * scaleFactor}px)`,
                    }}
                  >
                    {msg.text}
                  </div>
                );
              })}
            </div>
          </AbsoluteFill>
        )}

        {/* FEATURE 3 (f90-135): ALBUM CHROMATICS + 3-PHASE GTA TRANSITION */}
        {segment === 2 && (
          <AbsoluteFill
            style={{
              padding: `${160 * scaleFactor}px ${110 * scaleFactor}px ${90 * scaleFactor}px`,
              display: "flex",
              flexDirection: "column",
              justifyContent: "space-between",
            }}
          >
            <div
              style={{
                fontFamily: theme.fonts.sans,
                fontSize: 96 * scaleFactor,
                fontWeight: 900,
                lineHeight: 0.92,
                letterSpacing: "-0.04em",
                color: theme.colors.warmWhite,
              }}
            >
              <MaskedWordReveal
                text="EXTRACTED COLOR WORLDS"
                accentWord="COLOR"
                accentColor={theme.colors.amber}
                delay={1}
                stagger={3}
              />
            </div>

            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(4, 1fr)",
                gap: 24 * scaleFactor,
                height: 440 * scaleFactor,
              }}
            >
              {[
                { name: "Monochrome", bg: "#040407", fg: "#F4F0E8", tag: "AMOLED PURE" },
                { name: "Album Colors", bg: "#2B180A", fg: theme.colors.amber, tag: "PILLOW PALETTE" },
                { name: "Album Lyrics", bg: "#07070B", fg: theme.colors.cobalt, tag: "GLOW + WASH" },
                { name: "Album Cover", bg: "#1C142B", fg: theme.colors.orange, tag: "BLURRED 600PX" },
              ].map((th, idx) => {
                const tsp = spring({
                  frame: localF - idx * 4,
                  fps,
                  config: theme.spring.editorial,
                });
                return (
                  <div
                    key={th.name}
                    style={{
                      opacity: tsp,
                      transform: `translateY(${(1 - tsp) * 32 * scaleFactor}px)`,
                      borderRadius: 22 * scaleFactor,
                      background: th.bg,
                      border: `2px solid ${hexToRgba(th.fg, 0.55)}`,
                      padding: `${28 * scaleFactor}px`,
                      display: "flex",
                      flexDirection: "column",
                      justifyContent: "space-between",
                    }}
                  >
                      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                        <span
                          style={{
                            fontFamily: theme.fonts.mono,
                            fontSize: 13 * scaleFactor,
                            color: th.fg,
                            letterSpacing: "0.14em",
                          }}
                        >
                          {th.tag}
                        </span>
                        <div
                          style={{
                            width: 34 * scaleFactor,
                            height: 34 * scaleFactor,
                            borderRadius: 9 * scaleFactor,
                            background:
                              idx === 0
                                ? "#16161b"
                                : `linear-gradient(135deg, ${th.fg}, ${hexToRgba(th.bg, 0.9)})`,
                            border: `1px solid ${hexToRgba(th.fg, 0.45)}`,
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "center",
                          }}
                        >
                          <div
                            style={{
                              width: 10 * scaleFactor,
                              height: 10 * scaleFactor,
                              borderRadius: "50%",
                              background: th.fg,
                            }}
                          />
                        </div>
                      </div>
                    <div
                      style={{
                        fontFamily: theme.fonts.displayItalic,
                        fontSize: 54 * scaleFactor,
                        color: th.fg,
                        lineHeight: 1.0,
                      }}
                    >
                      Lyric
                    </div>
                    <div
                      style={{
                        fontFamily: theme.fonts.sans,
                        fontSize: 25 * scaleFactor,
                        fontWeight: 700,
                        color: theme.colors.warmWhite,
                      }}
                    >
                      {th.name}
                    </div>
                  </div>
                );
              })}
            </div>

            <GtaThreePhaseWipe triggerFrame={localF >= 22 ? frame - (localF - 22) : -99} durationFrames={16} />
          </AbsoluteFill>
        )}

        {/* FEATURE 4 (f135-180): SMART MULTI-SCREEN + ANDROID LIVE WALLPAPER */}
        {segment === 3 && (
          <AbsoluteFill
            style={{
              padding: `${160 * scaleFactor}px ${110 * scaleFactor}px ${90 * scaleFactor}px`,
              display: "grid",
              gridTemplateColumns: "1.15fr 0.85fr",
              gap: 58 * scaleFactor,
              alignItems: "center",
            }}
          >
            <div style={{ display: "flex", flexDirection: "column", gap: 28 * scaleFactor }}>
              <div
                style={{
                  fontFamily: theme.fonts.sans,
                  fontSize: 90 * scaleFactor,
                  fontWeight: 900,
                  lineHeight: 0.94,
                  letterSpacing: "-0.04em",
                  color: theme.colors.warmWhite,
                }}
              >
                <MaskedWordReveal
                  text="MULTI-MONITOR & ANDROID."
                  accentWord="ANDROID."
                  accentColor={theme.colors.turquoise}
                  delay={1}
                  stagger={3}
                />
              </div>

              {/* Dual display layout diagram */}
              <div style={{ display: "flex", gap: 22 * scaleFactor }}>
                {[
                  { title: "Primary Display", role: "Album Cover + Media Island" },
                  { title: "Secondary Display", role: "60 FPS Lyrics · Auto-Locked" },
                ].map((scr) => (
                  <div
                    key={scr.title}
                    style={{
                      flex: 1,
                      padding: `${26 * scaleFactor}px`,
                      borderRadius: 18 * scaleFactor,
                      background: "rgba(18, 22, 28, 0.9)",
                      border: `1.5px solid ${hexToRgba(theme.colors.turquoise, 0.45)}`,
                    }}
                  >
                    <div
                      style={{
                        fontFamily: theme.fonts.mono,
                        fontSize: 13 * scaleFactor,
                        color: theme.colors.turquoise,
                      }}
                    >
                      DISPLAY NODE
                    </div>
                    <div
                      style={{
                        fontFamily: theme.fonts.sans,
                        fontSize: 24 * scaleFactor,
                        fontWeight: 700,
                        color: theme.colors.warmWhite,
                        marginTop: 8 * scaleFactor,
                      }}
                    >
                      {scr.title}
                    </div>
                    <div
                      style={{
                        fontFamily: theme.fonts.sans,
                        fontSize: 16 * scaleFactor,
                        color: theme.colors.textMuted,
                        marginTop: 4 * scaleFactor,
                      }}
                    >
                      {scr.role}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Android Live Wallpaper Device Companion */}
            <div style={{ display: "flex", justifyContent: "center" }}>
              <div
                style={{
                  width: 310 * scaleFactor,
                  height: 580 * scaleFactor,
                  borderRadius: 42 * scaleFactor,
                  background: "#07090F",
                  border: `3px solid ${theme.colors.turquoise}`,
                  boxShadow: `0 ${28 * scaleFactor}px ${80 * scaleFactor}px rgba(33,214,197,0.22)`,
                  padding: `${28 * scaleFactor}px`,
                  display: "flex",
                  flexDirection: "column",
                  justifyContent: "space-between",
                  transform: `rotate(${interpolate(localF, [0, 28], [-6, 2], {
                    easing: theme.ease.expoOut,
                    extrapolateLeft: "clamp",
                    extrapolateRight: "clamp",
                  })}deg)`,
                }}
              >
                <div
                  style={{
                    fontFamily: theme.fonts.mono,
                    fontSize: 13 * scaleFactor,
                    color: theme.colors.turquoise,
                    textAlign: "center",
                    letterSpacing: "0.14em",
                  }}
                >
                  KOTLIN LIVE WALLPAPER
                </div>

                <div style={{ textAlign: "center" }}>
                  <div
                    style={{
                      fontFamily: theme.fonts.sans,
                      fontSize: 64 * scaleFactor,
                      fontWeight: 300,
                      color: theme.colors.warmWhite,
                    }}
                  >
                    22:45
                  </div>
                  <div
                    style={{
                      fontFamily: theme.fonts.displayItalic,
                      fontSize: 44 * scaleFactor,
                      color: theme.colors.turquoise,
                      marginTop: 36 * scaleFactor,
                    }}
                  >
                    sparkling
                  </div>
                </div>

                <div
                  style={{
                    padding: `${12 * scaleFactor}px`,
                    borderRadius: 99,
                    background: hexToRgba(theme.colors.turquoise, 0.2),
                    border: `1px solid ${theme.colors.turquoise}`,
                    textAlign: "center",
                    fontFamily: theme.fonts.mono,
                    fontSize: 13 * scaleFactor,
                    color: theme.colors.warmWhite,
                  }}
                >
                  LyricsWallpaperService
                </div>
              </div>
            </div>
          </AbsoluteFill>
        )}
      </CinematicCamera>

      {/* Beat cut optical micro-flashes at f0, f45, f90, f135 */}
      <OpticalFlash triggerFrame={0} peakOpacity={0.5} decayFrames={7} color={theme.colors.acidLime} />
      <OpticalFlash triggerFrame={45} peakOpacity={0.5} decayFrames={7} color={theme.colors.crimson} />
      <OpticalFlash triggerFrame={90} peakOpacity={0.5} decayFrames={7} color={theme.colors.amber} />
      <OpticalFlash triggerFrame={135} peakOpacity={0.5} decayFrames={7} color={theme.colors.turquoise} />
    </AbsoluteFill>
  );
};
