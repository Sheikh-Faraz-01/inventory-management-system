import { useLayoutEffect, useRef } from "react";

/**
 * Keep a textarea sized to its content, capped at `maxRows`.
 * Returns the ref to attach to the textarea.
 */
export function useAutoResize(value: string, maxRows = 8) {
  const ref = useRef<HTMLTextAreaElement>(null);

  useLayoutEffect(() => {
    const element = ref.current;
    if (!element) return;
    element.style.height = "0px";
    const style = window.getComputedStyle(element);
    const lineHeight = Number.parseFloat(style.lineHeight) || 20;
    const maxHeight = lineHeight * maxRows;
    const nextHeight = Math.min(element.scrollHeight, maxHeight);
    element.style.height = `${nextHeight}px`;
    element.style.overflowY = element.scrollHeight > maxHeight ? "auto" : "hidden";
  }, [maxRows, value]);

  return ref;
}
