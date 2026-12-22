import { createContext, useContext, useMemo } from "react";
import { useSharedValue } from "react-native-reanimated";

const HomeHeroAccentContext = createContext(null);

/**
 * Shared hero-card transition state so the home top gradient
 * can crossfade to match the visible card.
 */
export function HomeHeroAccentProvider({ children }) {
  const frontIndex = useSharedValue(0);
  const progress = useSharedValue(0);
  const direction = useSharedValue(1);
  const cardCount = useSharedValue(0);
  const videoTime = useSharedValue(0);

  const value = useMemo(
    () => ({ frontIndex, progress, direction, cardCount, videoTime }),
    [cardCount, direction, frontIndex, progress, videoTime]
  );

  return (
    <HomeHeroAccentContext.Provider value={value}>
      {children}
    </HomeHeroAccentContext.Provider>
  );
}

export function useHomeHeroAccent() {
  return useContext(HomeHeroAccentContext);
}
