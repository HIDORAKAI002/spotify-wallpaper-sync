import React from "react";
import { AbsoluteFill, interpolate, spring } from "remotion";
import { theme } from "../theme";
import { hexToRgba } from "../utils/colors";
import { useSceneProgress } from "../hooks/useSceneProgress";
import { CinematicCamera, ParallaxPlane } from "../components/CinematicCamera";
import { MaskedWordReveal } from "../components/KineticTypography";
import { DeterministicStarfield, ShootingComet } from "../components/ParticleSystem";
import {
  RealNowPlayingBadge,
  RealSettingsDrawer,
  RealTopMediaIsland,
  WindowsDesktopIconsColumn,
} from "../components/RealProductUI";
import { AtmosphericStage } from "../components/LightingEffects";
import { DirectionalWhipOverlay, OpticalFlash } from "../components/Transitions";

const LIVE_WORDS = [
  { word: "Waiting", x: 0.28, y: 0.44, start: 18, accent: false },
  { word: "in", x: 0.43, y: 0.39, start: 30, accent: false },
  { word: "a car,", x: 0.54, y: 0.48, start: 42, accent: true },
  { word: "under", x: 0.35, y: 0.59, start: 62, accent: false },
  { word: "midnight", x: 0.51, y: 0.62, start: 76, accent: true },
];

export const ProductRevealScene: React.FC = () => {
  const { frame, fps, durationInFrames, scaleFactor, beat } = useSceneProgress();

  // Virtual 3D camera push-in + orbital rotation across desktop stage -> drawer focus
  const camSpec = {
    scale: [
      { frame: 0, value: 0.84 },
      { frame: 26, value: 1.0, easing: theme.ease.expoOut },
      { frame: 82, value: 1.04, easing: theme.ease.quartOut },
      { frame: durationInFrames, value: 1.12, easing: theme.ease.expoIn },
    ],
    x: [
      { frame: 0, value: 0 },
      { frame: 68, value: 0 },
      { frame: 118, value: -58, easing: theme.ease.expoInOut },
      { frame: durationInFrames, value: -1020, easing: theme.ease.snapWhip },
    ],
    rotateY: [
      { frame: 0, value: 12 },
      { frame: 30, value: 2.5, easing: theme.ease.expoOut },
      { frame: 96, value: -5.5, easing: theme.ease.expoInOut },
      { frame: durationInFrames, value: -14, easing: theme.ease.expoIn },
    ],
    rotateX: [
      { frame: 0, value: 6 },
      { frame: 32, value: 1.5, easing: theme.ease.expoOut },
      { frame: 120, value: 3, easing: theme.ease.quartOut },
    ],
  };

  // Top Media Island opens cleanly at f50 (synchronized to ui_snap.wav)
  const islandOpen = interpolate(frame, [48, 72], [0, 1], {
    easing: theme.ease.expoOut,
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  // Settings drawer slides out from right 8-dot handle at f80
  const drawerSlide = spring({ frame: frame - 78, fps, config: theme.spring.editorial });
  const hudSpring = spring({ frame: frame - 18, fps, config: theme.spring.snappy });

  return (
    <AbsoluteFill style={{ backgroundColor: theme.colors.charcoal }}>
      <AtmosphericStage
        baseColor={theme.colors.charcoal}
        keyLightColor={theme.colors.orange}
        rimLightColor={theme.colors.turquoise}
        intensity={0.9 + beat * 0.2}
      />

      <CinematicCamera spec={camSpec} perspectivePx={3000}>
        {/* Far backdrop caption */}
        <ParallaxPlane depth={0.35}>
          <div
            style={{
              position: "absolute",
              top: 28 * scaleFactor,
              left: 0,
              right: 0,
              textAlign: "center",
              fontFamily: theme.fonts.mono,
              fontSize: 15 * scaleFactor,
              letterSpacing: "0.22em",
              color: theme.colors.orange,
              opacity: hudSpring,
            }}
          >
            03 // REAL WORKERW LAYER · BEHIND WINDOWS ICONS
          </div>
        </ParallaxPlane>

        {/* Main 3D Windows Desktop Stage */}
        <ParallaxPlane
          depth={1.0}
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <div
            style={{
              position: "relative",
              width: 1600 * scaleFactor,
              height: 890 * scaleFactor,
              borderRadius: 26 * scaleFactor,
              overflow: "hidden",
              background: "#06070B",
              border: `1.5px solid ${hexToRgba(theme.colors.turquoise, 0.35)}`,
              boxShadow: `0 ${44 * scaleFactor}px ${110 * scaleFactor}px rgba(0,0,0,0.85)`,
            }}
          >
            {/* Inside Wallpaper Layer: Album wash + shooting stars + centered clock */}
            <AbsoluteFill
              style={{
                background: `
                  radial-gradient(circle at 52% 45%, ${hexToRgba(theme.colors.orange, 0.16)}, transparent 58%),
                  radial-gradient(circle at 22% 76%, ${hexToRgba(theme.colors.turquoise, 0.14)}, transparent 55%)
                `,
              }}
            />

            <DeterministicStarfield count={36} seed={303} color={theme.colors.warmWhite} opacity={0.35} />

            {/* Live Shooting Star trails connecting words */}
            <ShootingComet
              x0Pct={0.28}
              y0Pct={0.44}
              x1Pct={0.43}
              y1Pct={0.39}
              startFrame={20}
              durationFrames={18}
              color={theme.colors.turquoise}
              headSize={22}
              trailLength={220}
            />
            <ShootingComet
              x0Pct={0.43}
              y0Pct={0.39}
              x1Pct={0.54}
              y1Pct={0.48}
              startFrame={34}
              durationFrames={18}
              color={theme.colors.orange}
              headSize={26}
              trailLength={250}
            />
            <ShootingComet
              x0Pct={0.54}
              y0Pct={0.48}
              x1Pct={0.51}
              y1Pct={0.62}
              startFrame={60}
              durationFrames={20}
              color={theme.colors.turquoise}
              headSize={26}
              trailLength={260}
            />

            {/* Floating Top Media Island */}
            <div
              style={{
                position: "absolute",
                top: 0,
                left: "50%",
                transform: "translateX(-50%)",
                zIndex: 25,
              }}
            >
              <RealTopMediaIsland
                openProgress={islandOpen}
                accent={theme.colors.orange}
                scale={scaleFactor * 1.05}
              />
            </div>

            {/* Centered Windows-style Desktop Clock Overlay */}
            <div
              style={{
                position: "absolute",
                top: "17%",
                left: "50%",
                transform: "translateX(-50%)",
                textAlign: "center",
                opacity: 0.8,
                pointerEvents: "none",
              }}
            >
              <div
                style={{
                  fontFamily: theme.fonts.sans,
                  fontSize: 94 * scaleFactor,
                  fontWeight: 300,
                  lineHeight: 0.96,
                  letterSpacing: "-0.02em",
                  color: theme.colors.warmWhite,
                  fontVariantNumeric: "tabular-nums",
                }}
              >
                22:45
              </div>
              <div
                style={{
                  fontFamily: theme.fonts.mono,
                  fontSize: 13 * scaleFactor,
                  letterSpacing: "0.24em",
                  marginTop: 6 * scaleFactor,
                  color: hexToRgba(theme.colors.warmWhite, 0.7),
                }}
              >
                FRIDAY · DEC 4
              </div>
            </div>

            {/* Top-Right ASCII Telemetry HUD from static/wallpaper.js */}
            <div
              style={{
                position: "absolute",
                top: 24 * scaleFactor,
                right: 28 * scaleFactor,
                fontFamily: theme.fonts.mono,
                fontSize: 12 * scaleFactor,
                letterSpacing: "0.06em",
                color: hexToRgba(theme.colors.warmWhite, 0.56),
              }}
            >
              [01:24/04:03] [B:{(0.55 + beat * 0.42).toFixed(2)} M:0.54 H:0.41] [60fps]
            </div>

            {/* Live popping lyric words inside wallpaper layer */}
            {LIVE_WORDS.map((item) => {
              const wsp = spring({
                frame: frame - item.start,
                fps,
                config: theme.spring.snappy,
              });
              const fadeAfter = interpolate(
                frame - item.start,
                [46, 60],
                [1, 0.18],
                { easing: theme.ease.expoOut, extrapolateLeft: "clamp", extrapolateRight: "clamp" }
              );
              if (frame < item.start) return null;
              return (
                <div
                  key={item.word}
                  style={{
                    position: "absolute",
                    left: `${item.x * 100}%`,
                    top: `${item.y * 100}%`,
                    transform: `translate(-50%, -50%) translateY(${(1 - wsp) * 26 * scaleFactor}px) scale(${0.86 + wsp * 0.14})`,
                    opacity: wsp * fadeAfter,
                    fontFamily: item.accent ? theme.fonts.displayItalic : theme.fonts.display,
                    fontSize: (item.accent ? 76 : 64) * scaleFactor,
                    fontWeight: 600,
                    color: item.accent ? theme.colors.orange : theme.colors.warmWhite,
                    textShadow: item.accent
                      ? `0 0 ${30 * scaleFactor}px ${hexToRgba(theme.colors.orange, 0.5)}`
                      : `0 ${6 * scaleFactor}px ${22 * scaleFactor}px rgba(0,0,0,0.8)`,
                    whiteSpace: "nowrap",
                  }}
                >
                  {item.word}
                </div>
              );
            })}

            {/* FOREGROUND LAYER (SHELLDLL_DefView Desktop Icons sitting ABOVE wallpaper!) */}
            <div
              style={{
                position: "absolute",
                left: 34 * scaleFactor,
                top: 38 * scaleFactor,
                zIndex: 18,
              }}
            >
              <WindowsDesktopIconsColumn scale={scaleFactor} highlightColor={theme.colors.turquoise} />
            </div>

            {/* Bottom-Left Now Playing Badge */}
            <div
              style={{
                position: "absolute",
                left: 28 * scaleFactor,
                bottom: 58 * scaleFactor,
                zIndex: 20,
              }}
            >
              <RealNowPlayingBadge accent={theme.colors.turquoise} scale={scaleFactor} />
            </div>

            {/* Dotted 8-dot Right Edge Handle */}
            <div
              style={{
                position: "absolute",
                right: 12 * scaleFactor,
                top: "50%",
                transform: "translateY(-50%)",
                fontFamily: theme.fonts.mono,
                fontSize: 13 * scaleFactor,
                lineHeight: 0.72,
                color: theme.colors.warmWhite,
                opacity: 0.75,
                whiteSpace: "pre",
              }}
            >
              {"  ·\n ··\n··\n ··\n  ·"}
            </div>

            {/* Slide-Out Wallpaper Settings Drawer */}
            <div
              style={{
                position: "absolute",
                right: 38 * scaleFactor,
                top: "50%",
                transform: `translateY(-50%) translateX(${(1 - drawerSlide) * 420 * scaleFactor}px)`,
                opacity: drawerSlide,
                zIndex: 35,
              }}
            >
              <RealSettingsDrawer
                activeTab="Look"
                activeTheme="Album Colors"
                activeEffect="Shooting Star"
                accent={theme.colors.orange}
                scale={scaleFactor}
              />
            </div>

            {/* Simulated Windows Taskbar along bottom edge */}
            <div
              style={{
                position: "absolute",
                left: 0,
                right: 0,
                bottom: 0,
                height: 44 * scaleFactor,
                background: "rgba(10, 11, 16, 0.88)",
                borderTop: "1px solid rgba(255,255,255,0.09)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                gap: 14 * scaleFactor,
                zIndex: 22,
              }}
            >
              {[theme.colors.cobalt, "#444", theme.colors.spotifyGreen, theme.colors.orange, "#555"].map(
                (col, i) => (
                  <div
                    key={i}
                    style={{
                      width: 20 * scaleFactor,
                      height: 20 * scaleFactor,
                      borderRadius: 5 * scaleFactor,
                      background: i === 2 ? col : "rgba(255,255,255,0.16)",
                      border: `1px solid ${hexToRgba(col, 0.6)}`,
                    }}
                  />
                )
              )}
            </div>
          </div>
        </ParallaxPlane>

        {/* Bottom-left editorial caption floating cleanly below monitor */}
        <ParallaxPlane
          depth={1.3}
          style={{
            pointerEvents: "none",
            display: "flex",
            flexDirection: "column",
            justifyContent: "flex-end",
            alignItems: "flex-start",
            padding: `${26 * scaleFactor}px ${140 * scaleFactor}px`,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 18 * scaleFactor }}>
            <div
              style={{
                width: 44 * scaleFactor,
                height: 3 * scaleFactor,
                background: theme.colors.orange,
              }}
            />
            <MaskedWordReveal
              text="Desktop icons stay clickable. Media Island & Drawer sync live."
              delay={32}
              stagger={3}
              style={{
                fontFamily: theme.fonts.sans,
                fontSize: 22 * scaleFactor,
                fontWeight: 600,
                color: theme.colors.warmWhite,
              }}
            />
          </div>
        </ParallaxPlane>
      </CinematicCamera>

      <OpticalFlash triggerFrame={2} peakOpacity={0.4} decayFrames={8} color={theme.colors.orange} />
      <DirectionalWhipOverlay triggerFrame={136} durationFrames={14} color={theme.colors.acidLime} />
    </AbsoluteFill>
  );
};
