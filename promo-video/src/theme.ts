import { Easing } from "remotion";
import { loadFont as loadDisplay } from "@remotion/google-fonts/CormorantGaramond";
import { loadFont as loadEditorial } from "@remotion/google-fonts/PlayfairDisplay";
import { loadFont as loadSans } from "@remotion/google-fonts/Inter";
import { loadFont as loadMono } from "@remotion/google-fonts/JetBrainsMono";

const displayLoaded = loadDisplay("normal", {
  weights: ["500", "600", "700"],
  subsets: ["latin"],
  ignoreTooManyRequestsWarning: true,
});
const displayItalicLoaded = loadDisplay("italic", {
  weights: ["500", "600"],
  subsets: ["latin"],
  ignoreTooManyRequestsWarning: true,
});
const editorialLoaded = loadEditorial("italic", {
  weights: ["500", "700"],
  subsets: ["latin"],
  ignoreTooManyRequestsWarning: true,
});
const sansLoaded = loadSans("normal", {
  weights: ["400", "500", "600", "700", "800", "900"],
  subsets: ["latin"],
  ignoreTooManyRequestsWarning: true,
});
const monoLoaded = loadMono("normal", {
  weights: ["400", "500", "600", "700"],
  subsets: ["latin"],
  ignoreTooManyRequestsWarning: true,
});

export const theme = {
  colors: {
    // Expressive Art-Directed Palette
    charcoal: "#101014",
    obsidian: "#07070B",
    slateDeep: "#0D1017",
    warmWhite: "#F4F0E8",
    cobalt: "#376BFF",
    orange: "#FF6338",
    ultraviolet: "#A66CFF",
    acidLime: "#D6FF43",
    turquoise: "#21D6C5",
    crimson: "#FF365F",
    amber: "#FFB547",
    spotifyGreen: "#1DB954",

    // Semantic aliases & legacy PromoVideo tokens
    bg: "#101014",
    bgAlt: "#101018",
    text: "#F4F0E8",
    textMuted: "#A5A29E",
    textDim: "#A1A1B0",
    textDark: "#101014",
    primary: "#D6FF43",
    accent: "#376BFF",
    glow: "rgba(29, 185, 84, 0.36)",
    border: "rgba(255, 255, 255, 0.11)",
    borderLight: "rgba(244, 240, 232, 0.14)",
    borderDark: "rgba(16, 16, 20, 0.16)",
  },
  fonts: {
    display: displayLoaded.fontFamily,
    displayItalic: displayItalicLoaded.fontFamily,
    editorial: editorialLoaded.fontFamily,
    sans: sansLoaded.fontFamily,
    mono: monoLoaded.fontFamily,
  },
  ease: {
    expoOut: Easing.bezier(0.16, 1, 0.3, 1),
    expoInOut: Easing.bezier(0.87, 0, 0.13, 1),
    expoIn: Easing.bezier(0.7, 0, 0.84, 0),
    quartOut: Easing.bezier(0.25, 1, 0.5, 1),
    snapWhip: Easing.bezier(0.9, 0.02, 0.1, 0.99),
    anticipate: Easing.bezier(0.36, -0.32, 0.2, 1.15),
    out: Easing.bezier(0.16, 1, 0.3, 1),
    inOut: Easing.bezier(0.83, 0, 0.17, 1),
    in: Easing.bezier(0.7, 0, 0.84, 0),
  },
  spring: {
    impact: { damping: 12, stiffness: 220, mass: 0.7 },
    snappy: { damping: 14, stiffness: 180, mass: 0.6 },
    editorial: { damping: 22, stiffness: 110, mass: 0.9 },
    heavy: { damping: 24, stiffness: 90, mass: 1.3 },
    whip: { damping: 16, stiffness: 280, mass: 0.55 },
    smooth: { damping: 20, stiffness: 90, mass: 1 },
    bouncy: { damping: 11, stiffness: 170, mass: 0.7 },
  },
  timing: {
    fps: 30,
    bpm: 120,
    totalFrames: 900,
    scenes: {
      opening: { start: 0, duration: 90 },       // 00:00-00:03
      identity: { start: 90, duration: 120 },   // 00:03-00:07
      product: { start: 210, duration: 150 },   // 00:07-00:12
      features: { start: 360, duration: 180 },  // 00:12-00:18
      engineering: { start: 540, duration: 150 },// 00:18-00:23
      hero: { start: 690, duration: 120 },      // 00:23-00:27
      endCard: { start: 810, duration: 90 },    // 00:27-00:30
    },
  },
} as const;
