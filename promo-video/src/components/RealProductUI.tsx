import React from "react";
import { interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import { theme } from "../theme";
import { hexToRgba } from "../utils/colors";
import { beatImpulse } from "../utils/timing";

interface MediaIslandProps {
  openProgress?: number; // 0 collapsed -> 1 expanded
  trackTitle?: string;
  artist?: string;
  lyricLine?: string;
  accent?: string;
  scale?: number;
}

export const RealTopMediaIsland: React.FC<MediaIslandProps> = ({
  openProgress = 1,
  trackTitle = "Midnight City",
  artist = "M83 · Hurry Up, We're Dreaming",
  lyricLine = "Waiting in a car, waiting for the ride in the dark",
  accent = theme.colors.orange,
  scale = 1,
}) => {
  const height = interpolate(openProgress, [0, 1], [16, 152], {
    easing: theme.ease.expoOut,
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const contentOpacity = interpolate(openProgress, [0.25, 0.85], [0, 1], {
    easing: theme.ease.expoOut,
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  return (
    <div
      style={{
        width: 390 * scale,
        height: height * scale,
        borderRadius: `0 0 ${20 * scale}px ${20 * scale}px`,
        background: "rgba(12, 12, 16, 0.96)",
        border: `1px solid ${hexToRgba(accent, 0.42)}`,
        borderTop: "none",
        color: theme.colors.warmWhite,
        overflow: "hidden",
        boxShadow: `0 ${18 * scale}px ${48 * scale}px rgba(0,0,0,0.65)`,
      }}
    >
      <div
        style={{
          opacity: contentOpacity,
          transform: `translateY(${(1 - contentOpacity) * -10 * scale}px)`,
          padding: `${16 * scale}px ${16 * scale}px ${10 * scale}px`,
          display: "flex",
          flexDirection: "column",
          gap: 10 * scale,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 12 * scale }}>
          {/* Album art square matching .media-island__cover */}
          <div
            style={{
              width: 48 * scale,
              height: 48 * scale,
              borderRadius: 9 * scale,
              flexShrink: 0,
              background: `linear-gradient(135deg, ${accent}, ${theme.colors.cobalt} 75%, #161026)`,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              border: `1px solid rgba(255,255,255,0.18)`,
            }}
          >
            <div
              style={{
                width: 16 * scale,
                height: 16 * scale,
                borderRadius: "50%",
                border: `${2 * scale}px solid rgba(255,255,255,0.85)`,
              }}
            />
          </div>

          <div style={{ flex: 1, minWidth: 0 }}>
            <div
              style={{
                fontFamily: theme.fonts.sans,
                fontSize: 14.5 * scale,
                fontWeight: 700,
                color: theme.colors.warmWhite,
                whiteSpace: "nowrap",
                overflow: "hidden",
                textOverflow: "ellipsis",
              }}
            >
              {trackTitle}
            </div>
            <div
              style={{
                fontFamily: theme.fonts.sans,
                fontSize: 12 * scale,
                color: "#b9b9c2",
                whiteSpace: "nowrap",
                overflow: "hidden",
                textOverflow: "ellipsis",
              }}
            >
              {artist}
            </div>
          </div>

          <div
            style={{
              fontFamily: theme.fonts.mono,
              fontSize: 9.5 * scale,
              padding: `${3 * scale}px ${7 * scale}px`,
              borderRadius: 99,
              background: hexToRgba(accent, 0.2),
              color: accent,
              letterSpacing: "0.08em",
            }}
          >
            ISLAND
          </div>
        </div>

        {/* Media controls */}
        <div
          style={{
            display: "flex",
            justifyContent: "center",
            alignItems: "center",
            gap: 24 * scale,
            fontSize: 14 * scale,
            color: theme.colors.warmWhite,
            fontFamily: theme.fonts.sans,
          }}
        >
          <span style={{ opacity: 0.72 }}>⏮</span>
          <span
            style={{
              padding: `${3 * scale}px ${14 * scale}px`,
              borderRadius: 8 * scale,
              background: "rgba(255,255,255,0.14)",
              fontWeight: 700,
            }}
          >
            ❚❚
          </span>
          <span style={{ opacity: 0.72 }}>⏭</span>
        </div>

        <div
          style={{
            fontFamily: theme.fonts.sans,
            fontSize: 12 * scale,
            color: "#d4d4dc",
            textAlign: "center",
            whiteSpace: "nowrap",
            overflow: "hidden",
            textOverflow: "ellipsis",
          }}
        >
          {lyricLine}
        </div>
      </div>
    </div>
  );
};

interface NowPlayingProps {
  title?: string;
  artist?: string;
  badge?: string;
  accent?: string;
  scale?: number;
}

export const RealNowPlayingBadge: React.FC<NowPlayingProps> = ({
  title = "Midnight City",
  artist = "M83",
  badge = "SYNCED",
  accent = theme.colors.turquoise,
  scale = 1,
}) => {
  const frame = useCurrentFrame();
  const beat = beatImpulse(frame, 4.0);
  const eqH = [
    4 + 9 * Math.abs(Math.sin(frame * 0.25)),
    4 + 11 * Math.abs(Math.cos(frame * 0.31 + 0.8)) + beat * 4,
    4 + 8 * Math.abs(Math.sin(frame * 0.28 + 1.6)),
  ];

  return (
    <div
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: 12 * scale,
        padding: `${9 * scale}px ${15 * scale}px`,
        borderRadius: 999,
        background: "rgba(6, 6, 10, 0.88)",
        border: `1px solid ${hexToRgba(accent, 0.42)}`,
      }}
    >
      <div
        style={{
          width: 28 * scale,
          height: 28 * scale,
          borderRadius: "50%",
          background: `linear-gradient(135deg, ${accent}, ${theme.colors.cobalt})`,
          border: `1px solid rgba(255,255,255,0.28)`,
        }}
      />
      <div
        style={{
          display: "flex",
          alignItems: "flex-end",
          gap: 3 * scale,
          height: 16 * scale,
        }}
      >
        {eqH.map((h, i) => (
          <span
            key={i}
            style={{
              width: 2.5 * scale,
              height: Math.min(16, h) * scale,
              borderRadius: 99,
              background: accent,
            }}
          />
        ))}
      </div>
      <div style={{ display: "flex", flexDirection: "column" }}>
        <span
          style={{
            fontFamily: theme.fonts.sans,
            fontSize: 12.5 * scale,
            fontWeight: 600,
            color: theme.colors.warmWhite,
          }}
        >
          {title}
        </span>
        <span
          style={{
            fontFamily: theme.fonts.sans,
            fontSize: 11 * scale,
            color: "rgba(255,255,255,0.58)",
          }}
        >
          {artist}
        </span>
      </div>
      <span
        style={{
          fontFamily: theme.fonts.mono,
          fontSize: 9.5 * scale,
          fontWeight: 700,
          letterSpacing: "0.08em",
          padding: `${3 * scale}px ${8 * scale}px`,
          borderRadius: 999,
          background: hexToRgba(accent, 0.2),
          color: accent,
        }}
      >
        {badge}
      </span>
    </div>
  );
};

interface SettingsDrawerProps {
  activeTab?: "Look" | "Display" | "Motion" | "Lyrics" | "System";
  activeTheme?: string;
  activeEffect?: string;
  accent?: string;
  scale?: number;
}

/**
 * Faithful visual replica of .settings-drawer from static/index.html + static/styles.css
 */
export const RealSettingsDrawer: React.FC<SettingsDrawerProps> = ({
  activeTab = "Look",
  activeTheme = "Album Colors",
  activeEffect = "Shooting Star",
  accent = theme.colors.orange,
  scale = 1,
}) => {
  const tabs: Array<SettingsDrawerProps["activeTab"]> = [
    "Look",
    "Display",
    "Motion",
    "Lyrics",
    "System",
  ];
  const themes = ["Monochrome", "Album Colors", "Album Lyrics", "Album Cover"];
  const effects = [
    "Shooting Star",
    "Constellation",
    "Beat Pulse",
    "Minimal Drift",
    "ASCII Rain",
  ];

  return (
    <div
      style={{
        width: 344 * scale,
        padding: `${18 * scale}px`,
        borderRadius: 18 * scale,
        background: "rgba(10, 10, 14, 0.96)",
        border: `1px solid ${hexToRgba(accent, 0.35)}`,
        color: theme.colors.warmWhite,
        boxShadow: `0 ${28 * scale}px ${70 * scale}px rgba(0,0,0,0.72)`,
        fontFamily: theme.fonts.sans,
      }}
    >
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          fontSize: 13 * scale,
          fontWeight: 700,
          letterSpacing: "0.06em",
          textTransform: "uppercase",
          color: "rgba(255,255,255,0.85)",
          marginBottom: 14 * scale,
        }}
      >
        <span>Wallpaper Settings</span>
        <span style={{ opacity: 0.55, fontSize: 17 * scale }}>×</span>
      </div>

      {/* 5 real settings tabs */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(5, 1fr)",
          gap: 4 * scale,
          padding: 4 * scale,
          borderRadius: 10 * scale,
          background: "rgba(255,255,255,0.05)",
          marginBottom: 14 * scale,
        }}
      >
        {tabs.map((tab) => {
          const isAct = tab === activeTab;
          return (
            <div
              key={tab}
              style={{
                textAlign: "center",
                padding: `${7 * scale}px ${2 * scale}px`,
                borderRadius: 7 * scale,
                fontSize: 11 * scale,
                fontWeight: 600,
                background: isAct ? hexToRgba(accent, 0.26) : "transparent",
                color: isAct ? "#FFFFFF" : "#a8a9b3",
                border: isAct ? `1px solid ${hexToRgba(accent, 0.55)}` : "1px solid transparent",
              }}
            >
              {tab}
            </div>
          );
        })}
      </div>

      {/* Themes Grid */}
      <div style={{ marginBottom: 14 * scale }}>
        <div style={{ fontSize: 11 * scale, color: "#b9bac3", marginBottom: 7 * scale }}>
          Theme
        </div>
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "1fr 1fr",
            gap: 6 * scale,
          }}
        >
          {themes.map((tName) => {
            const isSel = tName === activeTheme;
            return (
              <div
                key={tName}
                style={{
                  padding: `${8 * scale}px ${8 * scale}px`,
                  borderRadius: 9 * scale,
                  fontSize: 11.5 * scale,
                  fontWeight: 600,
                  textAlign: "center",
                  background: isSel ? hexToRgba(accent, 0.22) : "rgba(255,255,255,0.05)",
                  border: `1px solid ${
                    isSel ? accent : "rgba(255,255,255,0.12)"
                  }`,
                  color: "#fff",
                }}
              >
                {tName}
              </div>
            );
          })}
        </div>
      </div>

      {/* Effects Grid */}
      <div style={{ marginBottom: 14 * scale }}>
        <div style={{ fontSize: 11 * scale, color: "#b9bac3", marginBottom: 7 * scale }}>
          Visual Effect
        </div>
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "1fr 1fr",
            gap: 6 * scale,
          }}
        >
          {effects.map((eName, i) => {
            const isSel = eName === activeEffect;
            return (
              <div
                key={eName}
                style={{
                  gridColumn: i === 4 ? "span 2" : undefined,
                  padding: `${8 * scale}px ${8 * scale}px`,
                  borderRadius: 9 * scale,
                  fontSize: 11.5 * scale,
                  fontWeight: 600,
                  textAlign: "center",
                  background: isSel ? hexToRgba(accent, 0.22) : "rgba(255,255,255,0.05)",
                  border: `1px solid ${
                    isSel ? accent : "rgba(255,255,255,0.12)"
                  }`,
                  color: "#fff",
                }}
              >
                {eName}
              </div>
            );
          })}
        </div>
      </div>

      {/* Footer note & version */}
      <div
        style={{
          paddingTop: 10 * scale,
          borderTop: "1px solid rgba(255,255,255,0.1)",
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          fontSize: 11 * scale,
          fontFamily: theme.fonts.mono,
          color: "#9a9ba6",
        }}
      >
        <span>v1.0.1</span>
        <span style={{ color: accent }}>Check for updates</span>
      </div>
    </div>
  );
};

interface DesktopIconsProps {
  scale?: number;
  highlightColor?: string;
}

export const WindowsDesktopIconsColumn: React.FC<DesktopIconsProps> = ({
  scale = 1,
  highlightColor = theme.colors.cobalt,
}) => {
  const icons = [
    { label: "This PC", glyph: "PC", tint: theme.colors.cobalt },
    { label: "Spotify", glyph: "S", tint: theme.colors.spotifyGreen },
    { label: "Chrome", glyph: "C", tint: theme.colors.amber },
    { label: "SWS.exe", glyph: "✦", tint: highlightColor },
  ];

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 22 * scale }}>
      {icons.map((ic) => (
        <div
          key={ic.label}
          style={{
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            gap: 6 * scale,
            width: 66 * scale,
          }}
        >
          <div
            style={{
              width: 46 * scale,
              height: 46 * scale,
              borderRadius: 12 * scale,
              background: "rgba(18, 20, 28, 0.85)",
              border: `1.5px solid ${hexToRgba(ic.tint, 0.55)}`,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              fontFamily: theme.fonts.sans,
              fontSize: 17 * scale,
              fontWeight: 800,
              color: ic.tint,
              boxShadow: `0 ${10 * scale}px ${22 * scale}px rgba(0,0,0,0.55)`,
            }}
          >
            {ic.glyph}
          </div>
          <span
            style={{
              fontFamily: theme.fonts.sans,
              fontSize: 11.5 * scale,
              color: theme.colors.warmWhite,
              textShadow: `0 ${2 * scale}px ${6 * scale}px rgba(0,0,0,0.9)`,
            }}
          >
            {ic.label}
          </span>
        </div>
      ))}
    </div>
  );
};
