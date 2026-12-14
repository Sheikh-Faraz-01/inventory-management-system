import { useCallback, useEffect, useRef, useState } from "react";

/**
 * Scroll a message list to the bottom while the user is already near the
 * bottom, and expose a control for jumping back down after scrolling up.
 */
export function useAutoScroll(deps: unknown[], resetKey?: string) {
  const ref = useRef<HTMLDivElement>(null);
  const stickToBottomRef = useRef(true);
  const [atBottom, setAtBottom] = useState(true);

  const onScroll = useCallback(() => {
    const element = ref.current;
    if (!element) return;
    const distance =
      element.scrollHeight - element.scrollTop - element.clientHeight;
    const nearBottom = distance < 80;
    stickToBottomRef.current = nearBottom;
    setAtBottom(nearBottom);
  }, []);

  const scrollToBottom = useCallback((behavior: ScrollBehavior = "smooth") => {
    const element = ref.current;
    if (!element) return;
    element.scrollTo({ top: element.scrollHeight, behavior });
    stickToBottomRef.current = true;
    setAtBottom(true);
  }, []);

  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    if (stickToBottomRef.current) {
      element.scrollTop = element.scrollHeight;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);

  useEffect(() => {
    if (resetKey === undefined) return;
    const element = ref.current;
    if (!element) return;
    stickToBottomRef.current = true;
    element.scrollTop = element.scrollHeight;
    setAtBottom(true);
  }, [resetKey]);

  return { ref, atBottom, onScroll, scrollToBottom };
}
