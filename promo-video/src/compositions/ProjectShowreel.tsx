import React from "react";
import { AbsoluteFill, Audio, Sequence, staticFile } from "remotion";
import { theme } from "../theme";
import { MasterGradeAndGrain } from "../components/ColorGrade";
import { OpeningScene } from "../scenes/OpeningScene";
import { IdentityScene } from "../scenes/IdentityScene";
import { ProductRevealScene } from "../scenes/ProductRevealScene";
import { FeatureScene } from "../scenes/FeatureScene";
import { EngineeringScene } from "../scenes/EngineeringScene";
import { HeroScene } from "../scenes/HeroScene";
import { EndCardScene } from "../scenes/EndCardScene";

/**
 * 30-Second (900 Frames @ 30 FPS) 4K UHD Cinematic Project Showreel
 * Exactly 7 precision-choreographed scenes cut on 120-BPM beats (15 frames/beat).
 */
export const ProjectShowreel: React.FC = () => {
  const { scenes } = theme.timing;

  return (
    <AbsoluteFill style={{ backgroundColor: theme.colors.obsidian }}>
      {/* Original 30-second 120-BPM Stereo Master Score */}
      <Audio src={staticFile("sfx/showreel_30s.wav")} volume={0.78} />

      {/* Precision Synchronized SFX (placed 2-3 frames ahead of visual peak for perceived zero latency) */}
      <Sequence from={10} durationInFrames={30}>
        <Audio src={staticFile("sfx/impact_heavy.wav")} volume={0.85} />
      </Sequence>
      <Sequence from={84} durationInFrames={16}>
        <Audio src={staticFile("sfx/whip_pan.wav")} volume={0.72} />
      </Sequence>
      <Sequence from={204} durationInFrames={16}>
        <Audio src={staticFile("sfx/whip_pan.wav")} volume={0.76} />
      </Sequence>
      <Sequence from={258} durationInFrames={12}>
        <Audio src={staticFile("sfx/ui_snap.wav")} volume={0.68} />
      </Sequence>
      <Sequence from={328} durationInFrames={36}>
        <Audio src={staticFile("sfx/riser_sweep.wav")} volume={0.72} />
      </Sequence>
      <Sequence from={358} durationInFrames={30}>
        <Audio src={staticFile("sfx/impact_heavy.wav")} volume={0.9} />
      </Sequence>
      <Sequence from={403} durationInFrames={12}>
        <Audio src={staticFile("sfx/ui_snap.wav")} volume={0.65} />
      </Sequence>
      <Sequence from={448} durationInFrames={16}>
        <Audio src={staticFile("sfx/whip_pan.wav")} volume={0.7} />
      </Sequence>
      <Sequence from={493} durationInFrames={12}>
        <Audio src={staticFile("sfx/ui_snap.wav")} volume={0.7} />
      </Sequence>
      <Sequence from={538} durationInFrames={30}>
        <Audio src={staticFile("sfx/impact_heavy.wav")} volume={0.82} />
      </Sequence>
      <Sequence from={654} durationInFrames={38}>
        <Audio src={staticFile("sfx/riser_sweep.wav")} volume={0.85} />
      </Sequence>
      <Sequence from={688} durationInFrames={36}>
        <Audio src={staticFile("sfx/impact_heavy.wav")} volume={0.95} />
      </Sequence>
      <Sequence from={808} durationInFrames={66}>
        <Audio src={staticFile("sfx/shimmer_end.wav")} volume={0.82} />
      </Sequence>

      {/* Scene 01 — THE IMPACT (00:00-00:03 | f0-90) */}
      <Sequence from={scenes.opening.start} durationInFrames={scenes.opening.duration}>
        <OpeningScene />
      </Sequence>

      {/* Scene 02 — THE WORLD (00:03-00:07 | f90-210) */}
      <Sequence from={scenes.identity.start} durationInFrames={scenes.identity.duration}>
        <IdentityScene />
      </Sequence>

      {/* Scene 03 — THE PRODUCT REVEAL (00:07-00:12 | f210-360) */}
      <Sequence from={scenes.product.start} durationInFrames={scenes.product.duration}>
        <ProductRevealScene />
      </Sequence>

      {/* Scene 04 — THE FEATURE EXPLOSION (00:12-00:18 | f360-540) */}
      <Sequence from={scenes.features.start} durationInFrames={scenes.features.duration}>
        <FeatureScene />
      </Sequence>

      {/* Scene 05 — THE ENGINEERING (00:18-00:23 | f540-690) */}
      <Sequence from={scenes.engineering.start} durationInFrames={scenes.engineering.duration}>
        <EngineeringScene />
      </Sequence>

      {/* Scene 06 — THE HERO MOMENT (00:23-00:27 | f690-810) */}
      <Sequence from={scenes.hero.start} durationInFrames={scenes.hero.duration}>
        <HeroScene />
      </Sequence>

      {/* Scene 07 — THE FINAL SIGNATURE (00:27-00:30 | f810-900) */}
      <Sequence from={scenes.endCard.start} durationInFrames={scenes.endCard.duration}>
        <EndCardScene />
      </Sequence>

      {/* Layer 4-5: Unifying Grade, Subtle 35mm Grain & Vignette */}
      <MasterGradeAndGrain
        tintColor={theme.colors.cobalt}
        tintOpacity={0.07}
        vignetteStrength={0.32}
        grainOpacity={0.036}
      />
    </AbsoluteFill>
  );
};
