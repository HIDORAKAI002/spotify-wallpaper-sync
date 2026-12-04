import React from "react";
import { AbsoluteFill, Img, interpolate, spring, staticFile } from "remotion";
import { theme } from "../theme";
import { hexToRgba } from "../utils/colors";
import { useSceneProgress } from "../hooks/useSceneProgress";
import { CinematicCamera, ParallaxPlane } from "../components/CinematicCamera";
import { MaskedWordReveal } from "../components/KineticTypography";
import { WandLogoMark } from "../components/MotionGraphics";
import { AtmosphericStage } from "../components/LightingEffects";
import { OpticalFlash } from "../components/Transitions";

export const EndCardScene: React.FC = () => {
  const { frame, fps, durationInFrames, scaleFactor } = useSceneProgress();

  // Gentle serene settle
  const camSpec = {
    scale: [
      { frame: 0, value: 1.08 },
      { frame: 28, value: 1.0, easing: theme.ease.expoOut },
      { frame: durationInFrames, value: 0.99, easing: theme.ease.quartOut },
    ],
  };

  const cmdSpring = spring({ frame: frame - 26, fps, config: theme.spring.editorial });
  const metaSpring = spring({ frame: frame - 40, fps, config: theme.spring.editorial });

  // Subtle idle breath on final hold so final frame looks alive, never abrupt blank cut
  const logoFloat = frame > 28 ? Math.sin((frame - 28) * 0.08) * 4 * scaleFactor : 0;
  const resolveDim = interpolate(
    frame,
    [durationInFrames - 10, durationInFrames],
    [1, 0.92],
    { easing: theme.ease.expoOut, extrapolateLeft: "clamp", extrapolateRight: "clamp" }
  );

  return (
    <AbsoluteFill style={{ backgroundColor: theme.colors.charcoal, opacity: resolveDim }}>
      <AtmosphericStage
        baseColor={theme.colors.charcoal}
        keyLightColor={theme.colors.spotifyGreen}
        rimLightColor={theme.colors.cobalt}
        intensity={0.75}
      />

      <CinematicCamera spec={camSpec}>
        <ParallaxPlane
          depth={1.0}
          style={{
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            padding: `${80 * scaleFactor}px ${120 * scaleFactor}px`,
            gap: 28 * scaleFactor,
          }}
        >
          {/* Project Logo Lockup */}
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 26 * scaleFactor,
              transform: `translateY(${logoFloat}px)`,
            }}
          >
            <WandLogoMark
              size={104 * scaleFactor}
              delay={2}
              accent={theme.colors.spotifyGreen}
              showOrbitals={false}
            />
            <Img
              src={staticFile("assets/logo.png")}
              style={{
                width: 82 * scaleFactor,
                height: 82 * scaleFactor,
                borderRadius: 20 * scaleFactor,
                border: `1.5px solid ${hexToRgba(theme.colors.warmWhite, 0.16)}`,
                display: "none",
              }}
            />
          </div>

          <div
            style={{
              fontFamily: theme.fonts.display,
              fontSize: 108 * scaleFactor,
              fontWeight: 600,
              lineHeight: 0.94,
              letterSpacing: "-0.025em",
              color: theme.colors.warmWhite,
              textAlign: "center",
            }}
          >
            <MaskedWordReveal
              text="Spotify Wallpaper Sync"
              accentWord="Sync"
              accentColor={theme.colors.spotifyGreen}
              delay={8}
              stagger={4}
              style={{ justifyContent: "center" }}
            />
          </div>

          <div
            style={{
              fontFamily: theme.fonts.sans,
              fontSize: 30 * scaleFactor,
              fontWeight: 400,
              color: theme.colors.textMuted,
              textAlign: "center",
              maxWidth: 1120 * scaleFactor,
            }}
          >
            <MaskedWordReveal
              text="Live synced lyrics & reactive cover palettes behind every Windows icon."
              delay={18}
              stagger={2}
              style={{ justifyContent: "center" }}
            />
          </div>

          {/* 1-Line PowerShell Install Pill */}
          <div
            style={{
              opacity: cmdSpring,
              transform: `translateY(${(1 - cmdSpring) * 20 * scaleFactor}px)`,
              marginTop: 12 * scaleFactor,
              padding: `${20 * scaleFactor}px ${34 * scaleFactor}px`,
              borderRadius: 16 * scaleFactor,
              background: "rgba(7, 7, 11, 0.92)",
              border: `1.5px solid ${hexToRgba(theme.colors.spotifyGreen, 0.42)}`,
              boxShadow: `0 ${20 * scaleFactor}px ${60 * scaleFactor}px rgba(29, 185, 84, 0.16)`,
              display: "flex",
              alignItems: "center",
              gap: 16 * scaleFactor,
            }}
          >
            <span
              style={{
                fontFamily: theme.fonts.mono,
                fontSize: 19 * scaleFactor,
                fontWeight: 700,
                color: theme.colors.spotifyGreen,
              }}
            >
              PS&gt;
            </span>
            <span
              style={{
                fontFamily: theme.fonts.mono,
                fontSize: 19 * scaleFactor,
                color: theme.colors.warmWhite,
              }}
            >
              irm https://raw.githubusercontent.com/HIDORAKAI002/spotify-wallpaper-sync/main/installer/install.ps1 | iex
            </span>
          </div>

          {/* Single focused hero pill + repo metadata */}
          <div
            style={{
              opacity: metaSpring,
              transform: `translateY(${(1 - metaSpring) * 14 * scaleFactor}px)`,
              display: "flex",
              alignItems: "center",
              gap: 20 * scaleFactor,
              marginTop: 8 * scaleFactor,
            }}
          >
            <div
              style={{
                padding: `${16 * scaleFactor}px ${34 * scaleFactor}px`,
                borderRadius: 999,
                background: theme.colors.spotifyGreen,
                color: "#060807",
                fontFamily: theme.fonts.sans,
                fontSize: 21 * scaleFactor,
                fontWeight: 800,
                boxShadow: `0 0 ${48 * scaleFactor}px ${hexToRgba(theme.colors.spotifyGreen, 0.42)}`,
              }}
            >
              spotifysync --wallpaper
            </div>

            <div
              style={{
                padding: `${16 * scaleFactor}px ${26 * scaleFactor}px`,
                borderRadius: 999,
                background: "rgba(255,255,255,0.05)",
                border: `1px solid ${theme.colors.borderLight}`,
                fontFamily: theme.fonts.mono,
                fontSize: 16 * scaleFactor,
                color: theme.colors.warmWhite,
              }}
            >
              Windows 10/11 · Android · v1.0.1 · MIT
            </div>
          </div>
        </ParallaxPlane>
      </CinematicCamera>

      <OpticalFlash triggerFrame={0} peakOpacity={0.38} decayFrames={10} color={theme.colors.warmWhite} />
    </AbsoluteFill>
  );
};
