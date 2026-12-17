"use client";

import React, { createContext, useContext, useEffect, useState } from "react";

export type Theme = "dark" | "light";
export type AccentTheme = "ocean" | "emerald" | "violet" | "amber" | "rose" | "monochrome";
export type GlassIntensity = "minimal" | "standard" | "ultra";

interface ThemeContextValue {
  theme: Theme;
  toggleTheme: () => void;
  setTheme: (t: Theme) => void;
  accentTheme: AccentTheme;
  setAccentTheme: (a: AccentTheme) => void;
  glassIntensity: GlassIntensity;
  setGlassIntensity: (g: GlassIntensity) => void;
  reduceMotion: boolean;
  setReduceMotion: (v: boolean) => void;
  compactMode: boolean;
  setCompactMode: (v: boolean) => void;
}

const ThemeContext = createContext<ThemeContextValue>({
  theme: "dark",
  toggleTheme: () => {},
  setTheme: () => {},
  accentTheme: "ocean",
  setAccentTheme: () => {},
  glassIntensity: "standard",
  setGlassIntensity: () => {},
  reduceMotion: false,
  setReduceMotion: () => {},
  compactMode: false,
  setCompactMode: () => {},
});

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [theme, setThemeState] = useState<Theme>("dark");
  const [accentTheme, setAccentThemeState] = useState<AccentTheme>("ocean");
  const [glassIntensity, setGlassIntensityState] = useState<GlassIntensity>("standard");
  const [reduceMotion, setReduceMotionState] = useState(false);
  const [compactMode, setCompactModeState] = useState(false);

  useEffect(() => {
    const savedTheme = localStorage.getItem("storx_theme") as Theme | null;
    const initialTheme: Theme = savedTheme === "light" ? "light" : "dark";
    const savedAccent = (localStorage.getItem("storx_accent") as AccentTheme | null) ?? "ocean";
    const savedGlass = (localStorage.getItem("storx_glass") as GlassIntensity | null) ?? "standard";
    const savedMotion = localStorage.getItem("storx_reduce_motion") === "true";
    const savedCompact = localStorage.getItem("storx_compact") === "true";

    setThemeState(initialTheme);
    setAccentThemeState(savedAccent);
    setGlassIntensityState(savedGlass);
    setReduceMotionState(savedMotion);
    setCompactModeState(savedCompact);

    const root = document.documentElement;
    root.classList.toggle("dark", initialTheme === "dark");
    root.dataset.accent = savedAccent;
    root.dataset.glass = savedGlass;
    root.dataset.reduceMotion = String(savedMotion);
    root.dataset.density = savedCompact ? "compact" : "comfortable";
  }, []);

  const setTheme = (next: Theme) => {
    setThemeState(next);
    localStorage.setItem("storx_theme", next);
    document.documentElement.classList.toggle("dark", next === "dark");
  };

  const toggleTheme = () => {
    setTheme(theme === "dark" ? "light" : "dark");
  };

  const setAccentTheme = (next: AccentTheme) => {
    setAccentThemeState(next);
    localStorage.setItem("storx_accent", next);
    document.documentElement.dataset.accent = next;
  };

  const setGlassIntensity = (next: GlassIntensity) => {
    setGlassIntensityState(next);
    localStorage.setItem("storx_glass", next);
    document.documentElement.dataset.glass = next;
  };

  const setReduceMotion = (next: boolean) => {
    setReduceMotionState(next);
    localStorage.setItem("storx_reduce_motion", String(next));
    document.documentElement.dataset.reduceMotion = String(next);
  };

  const setCompactMode = (next: boolean) => {
    setCompactModeState(next);
    localStorage.setItem("storx_compact", String(next));
    document.documentElement.dataset.density = next ? "compact" : "comfortable";
  };

  return (
    <ThemeContext.Provider
      value={{
        theme,
        toggleTheme,
        setTheme,
        accentTheme,
        setAccentTheme,
        glassIntensity,
        setGlassIntensity,
        reduceMotion,
        setReduceMotion,
        compactMode,
        setCompactMode,
      }}
    >
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  return useContext(ThemeContext);
}
