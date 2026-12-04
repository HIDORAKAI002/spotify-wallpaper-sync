import React from "react";
import { AbsoluteFill, Audio, Sequence, staticFile } from "remotion";
import { BgMesh, Grade, Grain, Vignette } from "./components/Layers";
import { HookScene } from "./scenes/HookScene";
import { DesktopDemoScene } from "./scenes/DesktopDemoScene";
import { EngineScene } from "./scenes/EngineScene";
import { ModesScene } from "./scenes/ModesScene";
import { CtaScene } from "./scenes/CtaScene";

export const PromoVideo: React.FC = () => {
  return (
    <AbsoluteFill>
      {/* Layer 1: Animated ambient gradient mesh */}
      <BgMesh />

      {/* Master 120 BPM Electronic Soundtrack (20s @ 60fps = 1200f) */}
      <Audio src={staticFile("sfx/soundtrack.wav")} volume={0.78} />

      {/* Beat-synced SFX hits placed 3 frames early before visual impacts */}
      <Sequence from={3} durationInFrames={45}>
        <Audio src={staticFile("sfx/whoosh.wav")} volume={0.55} />
      </Sequence>
      <Sequence from={29} durationInFrames={40}>
        <Audio src={staticFile("sfx/hit.wav")} volume={0.75} />
      </Sequence>
      <Sequence from={137} durationInFrames={45}>
        <Audio src={staticFile("sfx/whoosh.wav")} volume={0.65} />
      </Sequence>
      <Sequence from={417} durationInFrames={40}>
        <Audio src={staticFile("sfx/hit.wav")} volume={0.75} />
      </Sequence>
      <Sequence from={675} durationInFrames={60}>
        <Audio src={staticFile("sfx/riser.wav")} volume={0.55} />
      </Sequence>
      <Sequence from={717} durationInFrames={40}>
        <Audio src={staticFile("sfx/hit.wav")} volume={0.85} />
      </Sequence>
      <Sequence from={987} durationInFrames={45}>
        <Audio src={staticFile("sfx/whoosh.wav")} volume={0.6} />
      </Sequence>
      <Sequence from={1039} durationInFrames={60}>
        <Audio src={staticFile("sfx/chime.wav")} volume={0.72} />
      </Sequence>

      {/* Layer 2-3: 5-Scene Beat-Cut Timeline (120 BPM = 30f/beat @ 60fps) */}
      <Sequence from={0} durationInFrames={150}>
        <HookScene />
      </Sequence>

      <Sequence from={140} durationInFrames={290}>
        <DesktopDemoScene />
      </Sequence>

      <Sequence from={420} durationInFrames={310}>
        <EngineScene />
      </Sequence>

      <Sequence from={720} durationInFrames={280}>
        <ModesScene />
      </Sequence>

      <Sequence from={990} durationInFrames={210}>
        <CtaScene />
      </Sequence>

      {/* Layer 4: Color grade */}
      <Grade />

      {/* Layer 5: Film grain + vignette */}
      <Grain />
      <Vignette />
    </AbsoluteFill>
  );
};
