import React from "react";
import { AbsoluteFill, Audio, Sequence, staticFile } from "remotion";
import { BgMesh, Grade, Grain, Vignette } from "./components/Layers";
import { HeroScene } from "./scenes/HeroScene";
import { FeaturesScene } from "./scenes/FeaturesScene";
import { CtaScene } from "./scenes/CtaScene";

export const PromoVideo: React.FC = () => {
  return (
    <AbsoluteFill>
      {/* Layer 1: Background Mesh */}
      <BgMesh />

      {/* Layer 2 & 3: Staged Scenes + SFX */}
      <Sequence from={0} durationInFrames={115}>
        <HeroScene />
        <Audio src={staticFile("sfx/hit.wav")} volume={0.65} />
      </Sequence>

      <Sequence from={105} durationInFrames={150}>
        <FeaturesScene />
        <Audio src={staticFile("sfx/whoosh.wav")} volume={0.5} />
      </Sequence>

      <Sequence from={245} durationInFrames={115}>
        <CtaScene />
        <Audio src={staticFile("sfx/chime.wav")} volume={0.6} />
      </Sequence>

      {/* Layer 4: Color Grade */}
      <Grade />

      {/* Layer 5: Grain & Vignette */}
      <Grain />
      <Vignette />
    </AbsoluteFill>
  );
};
