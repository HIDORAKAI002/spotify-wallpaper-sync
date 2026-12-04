import React from "react";
import { AbsoluteFill } from "remotion";
import { CameraSpec, useCameraMovement } from "../hooks/useCameraMovement";

interface CinematicCameraProps {
  spec: CameraSpec;
  perspectivePx?: number;
  children: React.ReactNode;
}

/**
 * Reusable 3D Virtual Camera Rig combining damped translation, orbital rotation,
 * focal scale push-in/pullback, and deterministic impact shake.
 */
export const CinematicCamera: React.FC<CinematicCameraProps> = ({
  spec,
  perspectivePx = 2800,
  children,
}) => {
  const cam = useCameraMovement(spec);

  return (
    <AbsoluteFill
      style={{
        perspective: `${perspectivePx}px`,
        transformStyle: "preserve-3d",
        overflow: "hidden",
      }}
    >
      <AbsoluteFill
        style={{
          transformStyle: "preserve-3d",
          transformOrigin: "50% 50%",
          transform: `translate3d(${cam.tx + cam.shakeX}px, ${cam.ty + cam.shakeY}px, 0px) scale(${cam.scale}) rotateX(${cam.rotateX}deg) rotateY(${cam.rotateY}deg) rotateZ(${cam.rotateZ}deg)`,
        }}
      >
        {children}
      </AbsoluteFill>
    </AbsoluteFill>
  );
};

interface ParallaxPlaneProps {
  depth: number; // <1 background, 1 midground, >1 foreground
  offsetX?: number;
  offsetY?: number;
  children: React.ReactNode;
  style?: React.CSSProperties;
}

export const ParallaxPlane: React.FC<ParallaxPlaneProps> = ({
  depth,
  offsetX = 0,
  offsetY = 0,
  children,
  style,
}) => {
  return (
    <AbsoluteFill
      style={{
        transform: `translate3d(${offsetX * depth}px, ${offsetY * depth}px, 0px)`,
        ...style,
      }}
    >
      {children}
    </AbsoluteFill>
  );
};
