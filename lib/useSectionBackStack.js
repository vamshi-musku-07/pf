import { useCallback, useEffect, useRef, useState } from "react";
import { BackHandler } from "react-native";

/**
 * Instagram / YouTube-style in-section navigation history.
 *
 * Hardware back order (step by step):
 * 1. Close top overlay / sheet / nested selection (via interceptBack)
 * 2. Pop previous bottom-nav tab
 * 3. Leave the section (onLeave)
 *
 * Tab presses push onto a stack. Revisiting a tab truncates to that entry
 * so you never loop Courts → Search → Courts → Search on back.
 */
export function useSectionBackStack({
  initialTab,
  onLeave,
  /** () => boolean — return true if this press was consumed */
  interceptBack,
} = {}) {
  const [tabStack, setTabStack] = useState(() => [initialTab]);
  const activeTab = tabStack[tabStack.length - 1];

  const onLeaveRef = useRef(onLeave);
  const interceptRef = useRef(interceptBack);
  onLeaveRef.current = onLeave;
  interceptRef.current = interceptBack;

  const openTab = useCallback((tab) => {
    if (tab == null) return;
    setTabStack((current) => {
      if (current[current.length - 1] === tab) return current;
      const seen = current.lastIndexOf(tab);
      if (seen >= 0) return current.slice(0, seen + 1);
      return [...current, tab];
    });
  }, []);

  const resetToTab = useCallback((tab) => {
    setTabStack([tab]);
  }, []);

  const popTab = useCallback(() => {
    setTabStack((current) => (current.length > 1 ? current.slice(0, -1) : current));
  }, []);

  useEffect(() => {
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      if (interceptRef.current?.()) return true;
      if (tabStack.length > 1) {
        setTabStack((current) => current.slice(0, -1));
        return true;
      }
      onLeaveRef.current?.();
      return true;
    });
    return () => sub.remove();
  }, [tabStack.length]);

  return {
    activeTab,
    tabStack,
    openTab,
    resetToTab,
    popTab,
    canPopTab: tabStack.length > 1,
  };
}
