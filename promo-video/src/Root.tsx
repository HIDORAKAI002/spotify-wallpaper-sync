import React from "react";
import { Composition } from "remotion";
import { ProjectShowreel } from "./compositions/ProjectShowreel";
import { PromoVideo } from "./PromoVideo";

export const RemotionRoot: React.FC = () => {
  return (
    <>
      <Composition
        id="ProjectShowreel"
        component={ProjectShowreel}
        durationInFrames={900}
        fps={30}
        width={3840}
        height={2160}
      />
      <Composition
        id="PromoVideo"
        component={PromoVideo}
        durationInFrames={1200}
        fps={60}
        width={1920}
        height={1080}
      />
    </>
  );
};
