import { Easing } from "remotion";

export const theme = {
  colors: {
    bg: "#07070B",
    bgAlt: "#101018",
    primary: "#1DB954",
    accent: "#7C3AED",
    text: "#F4F4F6",
    textDim: "#A1A1B0",
    glow: "rgba(29, 185, 84, 0.36)",
    border: "rgba(255, 255, 255, 0.11)",
  },
  ease: {
    out: Easing.bezier(0.16, 1, 0.3, 1),
    inOut: Easing.bezier(0.83, 0, 0.17, 1),
    in: Easing.bezier(0.7, 0, 0.84, 0),
  },
  spring: {
    snappy: { damping: 14, stiffness: 160, mass: 0.6 },
    smooth: { damping: 20, stiffness: 90, mass: 1 },
    bouncy: { damping: 11, stiffness: 170, mass: 0.7 },
  },
} as const;
