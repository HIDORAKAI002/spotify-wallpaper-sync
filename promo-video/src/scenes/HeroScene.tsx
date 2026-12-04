import React from "react";
import { AbsoluteFill, interpolate, spring } from "remotion";
import { Trail } from "@remotion/motion-blur";
import { theme } from "../theme";
import { hexToRgba } from "../utils/colors";
import { useSceneProgress } from "../hooks/useSceneProgress";
import { CinematicCamera, ParallaxPlane } from "../components/CinematicCamera";
import { MaskedWordReveal } from "../components/KineticTypography";
import { DeterministicStarfield, ShootingComet } from "../components/ParticleSystem";
import { WandLogoMark, WasapiSpectrum } from "../components/MotionGraphics";
import { RealNowPlayingBadge, RealTopMediaIsland } from "../components/RealProductUI";
import { AnamorphicBeam, AtmosphericStage } from "../components/LightingEffects";
import { OpticalFlash } from "../components/Transitions";

export const HeroScene: React.FC = () => {
  const { frame, fps, durationInFrames, scaleFactor, beat } = useSceneProgress();

  // Dramatic Hero Pullback + controlled impact shake right on bass drop (frame 0)
  const camSpec = {
    scale: [
      { frame: 0, value: 1.65 },
      { frame: 26, value: 1.0, easing: theme.ease.expoOut },
      { frame: 102, value: 0.96, easing: theme.ease.quartOut },
      { frame: durationInFrames, value: 1.08, easing: theme.ease.expoInOut },
    ],
    rotateZ: [
      { frame: 0, value: 3 },
      { frame: 26, value: 0, easing: theme.ease.expoOut },
    ],
    shakeAmplitude: 18,
    shakeStartFrame: 0,
    shakeDecayFrames: 16,
  };

  // Concentric bass explosion wave
  const shockScale = interpolate(frame, [0, 38], [0.25, 2.2], {
    easing: theme.ease.expoOut,
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const shockAlpha = interpolate(frame, [0, 38], [0.85, 0], {
    easing: theme.ease.expoOut,
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  // Top Media Island & UI converge smoothly in the outer constellation ring
  const uiConverge = spring({ frame: frame - 18, fps, config: theme.spring.editorial });
  const exitFade = interpolate(
    frame,
    [durationInFrames - 12, durationInFrames],
    [1, 0],
    { easing: theme.ease.expoIn, extrapolateLeft: "clamp", extrapolateRight: "clamp" }
  );

  return (
    <AbsoluteFill style={{ backgroundColor: theme.colors.obsidian, opacity: exitFade }}>
      <AtmosphericStage
        baseColor={theme.colors.obsidian}
        keyLightColor={theme.colors.acidLime}
        rimLightColor={theme.colors.orange}
        intensity={1.15 + beat * 0.35}
      />

      <CinematicCamera spec={camSpec}>
        {/* Far star field */}
        <ParallaxPlane depth={0.35}>
          <DeterministicStarfield count={72} seed={777} color={theme.colors.acidLime} opacity={0.6} />
        </ParallaxPlane>

        {/* Expanding circular shockwave + dual comet sweeps */}
        <ParallaxPlane depth={0.85}>
          <div
            style={{
              position: "absolute",
              left: "50%",
              top: "50%",
              width: 960 * scaleFactor,
              height: 960 * scaleFactor,
              borderRadius: "50%",
              border: `${3 * scaleFactor}px solid ${theme.colors.acidLime}`,
              transform: `translate(-50%, -50%) scale(${shockScale})`,
              opacity: shockAlpha,
              pointerEvents: "none",
            }}
          />

          <AnamorphicBeam color={theme.colors.orange} yPct={48} opacity={0.55 + beat * 0.25} />

          <Trail layers={5} lagInFrames={0.45} trailOpacity={0.7}>
            <ShootingComet
              x0Pct={0.05}
              y0Pct={0.85}
              x1Pct={0.94}
              y1Pct={0.18}
              startFrame={8}
              durationFrames={32}
              color={theme.colors.acidLime}
              headSize={34}
              trailLength={520}
            />
          </Trail>

          <Trail layers={4} lagInFrames={0.4} trailOpacity={0.65}>
            <ShootingComet
              x0Pct={0.92}
              y0Pct={0.76}
              x1Pct={0.1}
              y1Pct={0.26}
              startFrame={42}
              durationFrames={32}
              color={theme.colors.turquoise}
              headSize={28}
              trailLength={440}
            />
          </Trail>
        </ParallaxPlane>

        {/* Center Hero Composition */}
        <ParallaxPlane
          depth={1.0}
          style={{
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            padding: `${70 * scaleFactor}px ${100 * scaleFactor}px`,
            gap: 28 * scaleFactor,
          }}
        >
          {/* Floating real Top Media Island docked cleanly above */}
          <div
            style={{
              position: "absolute",
              top: 0,
              left: "50%",
              transform: `translateX(-50%) translateY(${(1 - uiConverge) * -80 * scaleFactor}px)`,
              opacity: uiConverge,
            }}
          >
            <RealTopMediaIsland
              openProgress={uiConverge}
              trackTitle="Midnight City"
              artist="M83 · Album Palette Live"
              lyricLine="Waiting in a car, waiting for the ride in the dark"
              accent={theme.colors.acidLime}
              scale={scaleFactor}
            />
          </div>

          <WandLogoMark
            size={140 * scaleFactor}
            delay={4}
            accent={theme.colors.acidLime}
            showOrbitals
          />

          <div
            style={{
              fontFamily: theme.fonts.sans,
              fontSize: 138 * scaleFactor,
              fontWeight: 900,
              lineHeight: 0.9,
              letterSpacing: "-0.045em",
              color: theme.colors.warmWhite,
              textAlign: "center",
              textTransform: "uppercase",
            }}
          >
            <MaskedWordReveal
              text="THE SOUNDTRACK,"
              delay={10}
              stagger={4}
              style={{ justifyContent: "center" }}
            />
          </div>

          <div
            style={{
              fontFamily: theme.fonts.displayItalic,
              fontSize: 152 * scaleFactor,
              fontWeight: 600,
              lineHeight: 0.96,
              color: theme.colors.acidLime,
              filter: `drop-shadow(0 0 ${32 * scaleFactor}px ${hexToRgba(theme.colors.acidLime, 0.42)})`,
              textAlign: "center",
            }}
          >
            <MaskedWordReveal
              text="now your wallpaper."
              delay={20}
              stagger={5}
              style={{ justifyContent: "center" }}
            />
          </div>

          {/* Lower converge bar: Now Playing pill + live WASAPI horizon */}
          <div
            style={{
              marginTop: 18 * scaleFactor,
              display: "flex",
              alignItems: "center",
              gap: 36 * scaleFactor,
              opacity: uiConverge,
              transform: `translateY(${(1 - uiConverge) * 28 * scaleFactor}px)`,
            }}
          >
            <RealNowPlayingBadge
              title="Midnight City"
              artist="M83 · 60 FPS Synced"
              accent={theme.colors.acidLime}
              scale={scaleFactor}
            />
            <WasapiSpectrum
              bars={20}
              widthPx={380 * scaleFactor}
              heightPx={46 * scaleFactor}
              primaryColor={theme.colors.acidLime}
              secondaryColor={theme.colors.orange}
            />
          </div>
        </ParallaxPlane>
      </CinematicCamera>

      <OpticalFlash triggerFrame={0} peakOpacity={0.78} decayFrames={12} color={theme.colors.acidLime} />
      <OpticalFlash triggerFrame={108} peakOpacity={0.5} decayFrames={12} color={theme.colors.warmWhite} />
    </AbsoluteFill>
  );
};
