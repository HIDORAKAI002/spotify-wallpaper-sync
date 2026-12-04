import React from "react";
import { AbsoluteFill, Img, interpolate, spring, staticFile } from "remotion";
import { theme } from "../theme";
import { hexToRgba } from "../utils/colors";
import { useSceneProgress } from "../hooks/useSceneProgress";
import { CinematicCamera, ParallaxPlane } from "../components/CinematicCamera";
import { KineticChars, MaskedWordReveal } from "../components/KineticTypography";
import { WandLogoMark } from "../components/MotionGraphics";
import { DirectionalWhipOverlay } from "../components/Transitions";

export const IdentityScene: React.FC = () => {
  const { frame, fps, durationInFrames, scaleFactor, beat } = useSceneProgress();

  // Horizontal whip-pan settle into editorial daylight bone paper canvas
  const camSpec = {
    x: [
      { frame: 0, value: 980 },
      { frame: 14, value: 0, easing: theme.ease.expoOut },
      { frame: 102, value: -34, easing: theme.ease.quartOut },
      { frame: durationInFrames, value: -1350, easing: theme.ease.snapWhip },
    ],
    scale: [
      { frame: 0, value: 1.06 },
      { frame: 20, value: 1.0, easing: theme.ease.expoOut },
      { frame: 105, value: 1.04, easing: theme.ease.quartOut },
    ],
  };

  // Watermark horizontal drift across daylight paper
  const watermarkX = interpolate(frame, [0, durationInFrames], [180, -240], {
    easing: theme.ease.quartOut,
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  }) * scaleFactor;

  const badgeSpring = spring({ frame: frame - 18, fps, config: theme.spring.editorial });
  const subSpring = spring({ frame: frame - 46, fps, config: theme.spring.editorial });

  // Orange architectural wipe reveal at exit
  const orangeSwipeScale = interpolate(frame, [104, durationInFrames], [0, 1.35], {
    easing: theme.ease.expoIn,
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  return (
    <AbsoluteFill style={{ backgroundColor: theme.colors.warmWhite }}>
      {/* Subtle architectural paper tint gradient */}
      <AbsoluteFill
        style={{
          backgroundImage: `
            radial-gradient(circle at 82% 20%, ${hexToRgba(theme.colors.cobalt, 0.14)}, transparent 56%),
            radial-gradient(circle at 18% 84%, ${hexToRgba(theme.colors.orange, 0.16)}, transparent 52%)
          `,
        }}
      />

      <CinematicCamera spec={camSpec}>
        {/* Layer A (Depth 0.3): Giant editorial cropped backdrop typography */}
        <ParallaxPlane depth={0.3}>
          <div
            style={{
              position: "absolute",
              left: watermarkX,
              top: "52%",
              transform: "translateY(-50%)",
              fontFamily: theme.fonts.sans,
              fontSize: 380 * scaleFactor,
              fontWeight: 900,
              letterSpacing: "-0.06em",
              color: hexToRgba(theme.colors.charcoal, 0.045),
              whiteSpace: "nowrap",
              userSelect: "none",
            }}
          >
            PROGMAN · WORKERW
          </div>
        </ParallaxPlane>

        {/* Layer B (Depth 1.0): Precision grid + identity lockup */}
        <ParallaxPlane
          depth={1.0}
          style={{
            padding: `${92 * scaleFactor}px ${120 * scaleFactor}px`,
            display: "flex",
            flexDirection: "column",
            justifyContent: "space-between",
          }}
        >
          {/* Top registration bar */}
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              opacity: badgeSpring,
              transform: `translateY(${(1 - badgeSpring) * 20 * scaleFactor}px)`,
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: 18 * scaleFactor }}>
              <Img
                src={staticFile("assets/logo.png")}
                style={{
                  width: 52 * scaleFactor,
                  height: 52 * scaleFactor,
                  borderRadius: 13 * scaleFactor,
                  boxShadow: `0 ${10 * scaleFactor}px ${24 * scaleFactor}px rgba(16,16,20,0.22)`,
                }}
              />
              <span
                style={{
                  fontFamily: theme.fonts.mono,
                  fontSize: 16 * scaleFactor,
                  fontWeight: 600,
                  letterSpacing: "0.14em",
                  color: theme.colors.charcoal,
                }}
              >
                02 // IDENTITY · WINDOWS 10/11 + ANDROID
              </span>
            </div>

            <div
              style={{
                padding: `${10 * scaleFactor}px ${22 * scaleFactor}px`,
                borderRadius: 999,
                background: theme.colors.cobalt,
                color: theme.colors.warmWhite,
                fontFamily: theme.fonts.mono,
                fontSize: 15 * scaleFactor,
                fontWeight: 700,
                letterSpacing: "0.08em",
                transform: `scale(${1 + beat * 0.03})`,
              }}
            >
              RELEASE v1.0.1 · MIT OPEN SOURCE
            </div>
          </div>

          {/* Centerpiece: Huge kinetic display title + rotating vector emblem */}
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 64 * scaleFactor,
            }}
          >
            <div style={{ display: "flex", flexDirection: "column", gap: 12 * scaleFactor }}>
              <div
                style={{
                  fontFamily: theme.fonts.sans,
                  fontSize: 124 * scaleFactor,
                  fontWeight: 900,
                  lineHeight: 0.9,
                  letterSpacing: "-0.045em",
                  color: theme.colors.charcoal,
                }}
              >
                <KineticChars text="SPOTIFY" delay={8} stagger={1.6} trackingFrom={0.18} trackingTo={-0.045} />
              </div>

              <div
                style={{
                  fontFamily: theme.fonts.displayItalic,
                  fontSize: 146 * scaleFactor,
                  fontWeight: 600,
                  lineHeight: 0.88,
                  color: theme.colors.orange,
                }}
              >
                <MaskedWordReveal text="Wallpaper" delay={18} stagger={4} />
              </div>

              <div
                style={{
                  fontFamily: theme.fonts.sans,
                  fontSize: 124 * scaleFactor,
                  fontWeight: 900,
                  lineHeight: 0.9,
                  letterSpacing: "-0.045em",
                  color: theme.colors.cobalt,
                }}
              >
                <KineticChars text="SYNC." delay={26} stagger={2} trackingFrom={0.2} trackingTo={-0.045} />
              </div>
            </div>

            {/* Crisp vector brand emblem right side */}
            <div
              style={{
                paddingRight: 40 * scaleFactor,
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                gap: 26 * scaleFactor,
              }}
            >
              <WandLogoMark
                size={270 * scaleFactor}
                delay={14}
                accent={theme.colors.cobalt}
                showOrbitals
              />
              <div
                style={{
                  fontFamily: theme.fonts.mono,
                  fontSize: 14 * scaleFactor,
                  color: hexToRgba(theme.colors.charcoal, 0.65),
                  letterSpacing: "0.14em",
                }}
              >
                LRCLIB · WASAPI · GSMTC
              </div>
            </div>
          </div>

          {/* Editorial purpose thesis */}
          <div
            style={{
              opacity: subSpring,
              transform: `translateY(${(1 - subSpring) * 26 * scaleFactor}px)`,
              display: "flex",
              justifyContent: "space-between",
              alignItems: "flex-end",
              borderTop: `1.5px solid ${hexToRgba(theme.colors.charcoal, 0.14)}`,
              paddingTop: 28 * scaleFactor,
            }}
          >
            <div
              style={{
                fontFamily: theme.fonts.sans,
                fontSize: 34 * scaleFactor,
                fontWeight: 500,
                lineHeight: 1.25,
                color: theme.colors.charcoal,
                maxWidth: 1180 * scaleFactor,
                letterSpacing: "-0.02em",
              }}
            >
              Live synced lyrics, extracted album-art palettes &amp; shooting-star typography
              running directly behind your desktop icons.
            </div>

            <div
              style={{
                fontFamily: theme.fonts.mono,
                fontSize: 15 * scaleFactor,
                color: theme.colors.orange,
                fontWeight: 700,
              }}
            >
              NO MIC · ZERO LAG
            </div>
          </div>
        </ParallaxPlane>
      </CinematicCamera>

      {/* Orange circular wipe transition into Scene 03 */}
      {orangeSwipeScale > 0 && (
        <div
          style={{
            position: "absolute",
            right: -300 * scaleFactor,
            top: "50%",
            width: 2600 * scaleFactor,
            height: 2600 * scaleFactor,
            borderRadius: "50%",
            background: theme.colors.charcoal,
            transform: `translateY(-50%) scale(${orangeSwipeScale})`,
            border: `${14 * scaleFactor}px solid ${theme.colors.orange}`,
            pointerEvents: "none",
          }}
        />
      )}
      <DirectionalWhipOverlay triggerFrame={106} durationFrames={14} color={theme.colors.orange} />
    </AbsoluteFill>
  );
};
