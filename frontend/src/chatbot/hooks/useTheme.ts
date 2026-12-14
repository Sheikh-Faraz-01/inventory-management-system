import { useEffect, useState } from "react";
import type { ChatTheme } from "../types";

function detectHostDark(): boolean {
  if (typeof document === "undefined") return false;
  const root = document.documentElement;
  if (root.classList.contains("dark")) return true;
  if (root.dataset.theme === "dark") return true;
  if (document.body?.classList.contains("dark")) return true;
  return false;
}

function prefersDark(): boolean {
  if (typeof window === "undefined" || !window.matchMedia) return false;
  return window.matchMedia("(prefers-color-scheme: dark)").matches;
}

/**
 * Resolve the widget theme. `inherit` follows the host's `.dark` class,
 * `data-theme="dark"`, or the operating-system preference.
 */
export function useResolvedTheme(theme: ChatTheme): "light" | "dark" {
  const [hostDark, setHostDark] = useState(detectHostDark);
  const [systemDark, setSystemDark] = useState(prefersDark);

  useEffect(() => {
    if (theme !== "inherit") return;
    const update = () => setHostDark(detectHostDark());
    update();
    const observer = new MutationObserver(update);
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["class", "data-theme"],
    });
    if (document.body) {
      observer.observe(document.body, {
        attributes: true,
        attributeFilter: ["class", "data-theme"],
      });
    }
    return () => observer.disconnect();
  }, [theme]);

  useEffect(() => {
    if (theme !== "inherit" || typeof window === "undefined" || !window.matchMedia) {
      return;
    }
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const update = () => setSystemDark(media.matches);
    update();
    media.addEventListener?.("change", update);
    return () => media.removeEventListener?.("change", update);
  }, [theme]);

  if (theme === "light" || theme === "dark") return theme;
  return hostDark || systemDark ? "dark" : "light";
}

export function useViewportWidth(): number {
  const [width, setWidth] = useState(
    () => (typeof window === "undefined" ? 1200 : window.innerWidth),
  );
  useEffect(() => {
    const onResize = () => setWidth(window.innerWidth);
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);
  return width;
}
