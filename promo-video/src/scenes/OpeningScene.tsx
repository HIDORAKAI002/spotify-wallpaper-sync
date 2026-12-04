import React from "react";
import { AbsoluteFill, interpolate, spring } from "remotion";
import { Trail } from "@remotion/motion-blur";
import { theme } from "../theme";
import { hexToRgba } from "../utils/colors";
import { useSceneProgress } from "../hooks/useSceneProgress";
import { CinematicCamera, ParallaxPlane } from "../components/CinematicCamera";
import { MaskedWordReveal } from "../components/KineticTypography";
import { DeterministicStarfield, ShootingComet } from "../components/ParticleSystem";
import { AnamorphicBeam, AtmosphericStage } from "../components/LightingEffects";
import { DirectionalWhipOverlay, OpticalFlash } from "../components/Transitions";

export const OpeningScene: React.FC = () => {
  const { frame, fps, durationInFrames, scaleFactor, beat } = useSceneProgress();

  // Rapid camera push-in + impact tremor @ frame 14 + whip-out @ frames 76..90
  const camSpec = {
    scale: [
      { frame: 0, value: 1.48 },
      { frame: 18, value: 1.0, easing: theme.ease.expoOut },
      { frame: 74, value: 1.04, easing: theme.ease.quartOut },
      { frame: durationInFrames, value: 1.18, easing: theme.ease.expoIn },
    ],
    x: [
      { frame: 0, value: 0 },
      { frame: 75, value: 0 },
      { frame: durationInFrames, value: -1150, easing: theme.ease.snapWhip },
    ],
    rotateZ: [
      { frame: 0, value: -2.5 },
      { frame: 22, value: 0, easing: theme.ease.expoOut },
      { frame: durationInFrames, value: 0 },
    ],
    shakeAmplitude: 14,
    shakeStartFrame: 13,
    shakeDecayFrames: 13,
  };

  // Central macro geometric constellation iris
  const ringSpring = spring({ frame: frame - 12, fps, config: theme.spring.impact });
  const ringRot = frame * 0.7;

  // Eyebrow kicker entrance
  const tagSpring = spring({ frame: frame - 24, fps, config: theme.spring.snappy });

  return (
    <AbsoluteFill style={{ backgroundColor: theme.colors.obsidian }}>
      <AtmosphericStage
        baseColor={theme.colors.obsidian}
        keyLightColor={theme.colors.acidLime}
        rimLightColor={theme.colors.cobalt}
        intensity={0.95 + beat * 0.25}
      />

      <CinematicCamera spec={camSpec}>
        {/* Far plane stars */}
        <ParallaxPlane depth={0.4}>
          <DeterministicStarfield count={54} seed={101} color={theme.colors.acidLime} opacity={0.45} />
        </ParallaxPlane>

        {/* Midground macro reticle + kinetic blade */}
        <ParallaxPlane depth={1.0}>
          {/* Anamorphic Acid Lime horizontal flare */}
          <div
            style={{
              opacity: interpolate(frame, [10, 18, 70], [0, 0.85, 0.45], {
                easing: theme.ease.expoOut,
                extrapolateLeft: "clamp",
                extrapolateRight: "clamp",
              }),
            }}
          >
            <AnamorphicBeam color={theme.colors.acidLime} yPct={50} opacity={0.62} />
          </div>

          {/* Macro Orbital Reticle */}
          <svg
            width={1100 * scaleFactor}
            height={1100 * scaleFactor}
            viewBox="0 0 600 600"
            style={{
              position: "absolute",
              left: "50%",
              top: "50%",
              transform: `translate(-50%, -50%) scale(${0.4 + ringSpring * 0.6}) rotate(${ringRot}deg)`,
              opacity: ringSpring * 0.65,
              pointerEvents: "none",
            }}
          >
            <circle
              cx="300"
              cy="300"
              r="260"
              fill="none"
              stroke={theme.colors.acidLime}
              strokeWidth="1.2"
              strokeDasharray="24 14 4 14"
            />
            <circle
              cx="300"
              cy="300"
              r="195"
              fill="none"
              stroke={theme.colors.warmWhite}
              strokeOpacity="0.22"
              strokeWidth="1"
            />
            <line
              x1="30"
              y1="300"
              x2="570"
              y2="300"
              stroke={hexToRgba(theme.colors.cobalt, 0.35)}
              strokeWidth="0.9"
            />
          </svg>

          {/* Fast motion-blurred primary comet slash on Beat 1 */}
          <Trail layers={5} lagInFrames={0.45} trailOpacity={0.65}>
            <ShootingComet
              x0Pct={-0.08}
              y0Pct={0.78}
              x1Pct={0.86}
              y1Pct={0.22}
              startFrame={2}
              durationFrames={26}
              color={theme.colors.acidLime}
              headSize={36}
              trailLength={520}
            />
          </Trail>

          {/* Counter-comet */}
          <Trail layers={4} lagInFrames={0.4} trailOpacity={0.55}>
            <ShootingComet
              x0Pct={1.06}
              y0Pct={0.28}
              x1Pct={0.18}
              y1Pct={0.72}
              startFrame={36}
              durationFrames={24}
              color={theme.colors.cobalt}
              headSize={26}
              trailLength={380}
            />
          </Trail>
        </ParallaxPlane>

        {/* Foreground architectural kinetic type */}
        <ParallaxPlane
          depth={1.25}
          style={{
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            padding: `0 ${110 * scaleFactor}px`,
            gap: 20 * scaleFactor,
          }}
        >
          <div
            style={{
              opacity: tagSpring,
              transform: `translateY(${(1 - tagSpring) * 18 * scaleFactor}px)`,
              fontFamily: theme.fonts.mono,
              fontSize: 16 * scaleFactor,
              letterSpacing: "0.28em",
              color: theme.colors.acidLime,
              textTransform: "uppercase",
            }}
          >
            SWS::WallpaperLayer · 60 FPS Canvas
          </div>

          <div
            style={{
              fontFamily: theme.fonts.sans,
              fontSize: 138 * scaleFactor,
              fontWeight: 900,
              lineHeight: 0.9,
              letterSpacing: "-0.04em",
              color: theme.colors.warmWhite,
              textAlign: "center",
              textTransform: "uppercase",
            }}
          >
            <MaskedWordReveal
              text="YOUR DESKTOP"
              delay={8}
              stagger={4}
              style={{ justifyContent: "center" }}
            />
          </div>

          <div
            style={{
              fontFamily: theme.fonts.displayItalic,
              fontSize: 152 * scaleFactor,
              fontWeight: 600,
              lineHeight: 0.92,
              color: theme.colors.acidLime,
              textShadow: `0 0 ${48 * scaleFactor}px ${hexToRgba(theme.colors.acidLime, 0.35)}`,
              textAlign: "center",
            }}
          >
            <MaskedWordReveal
              text="never sat still."
              delay={18}
              stagger={4}
              style={{ justifyContent: "center" }}
            />
          </div>
        </ParallaxPlane>
      </CinematicCamera>

      {/* Impact optical flash at comet peak + whip pan exit overlay */}
      <OpticalFlash triggerFrame={13} peakOpacity={0.55} decayFrames={9} color={theme.colors.acidLime} />
      <DirectionalWhipOverlay triggerFrame={76} durationFrames={14} color={theme.colors.warmWhite} />
    </AbsoluteFill>
  );
};
