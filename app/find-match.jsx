import { useCallback, useState, useSyncExternalStore } from "react";
import { createNativeStackNavigator } from "@react-navigation/native-stack";
import { useRouter } from "expo-router";
import { useReducedMotion } from "react-native-reanimated";
import { useAppearance } from "@/context/AppearanceContext";
import { getAppTheme } from "@/constants/appearanceTheme";
import { MatchContext } from "@/features/matchmaking/ui";
import { createMatchService, initialSearch } from "@/features/matchmaking/service";
import { defaults } from "@/features/matchmaking/sports";
import { getPlayerProfile } from "@/features/matchmaking/players";
import Discover from "@/features/matchmaking/Discover";
import { Player } from "@/features/matchmaking/HeadToHead";
import Search from "@/features/matchmaking/Search";
import Setup from "@/features/matchmaking/Setup";
import { Game, InvitationPage } from "@/features/matchmaking/Lists";
import { Courts, Directions, Lobby } from "@/features/matchmaking/Lobby";

const Stack = createNativeStackNavigator();
const screens = {
  Discover,
  Player,
  Challenge: Setup,
  Host: Setup,
  Reschedule: Setup,
  Search,
  Game,
  Invitations: InvitationPage,
  Courts,
  Lobby,
  Directions,
};
const api = createMatchService();

export default function FindMatch() {
  const router = useRouter();
  const { isDark } = useAppearance();
  const reduced = useReducedMotion();
  const theme = getAppTheme(isDark);
  const [search, change] = useState(initialSearch);
  const [tab, setTab] = useState("For You");
  const state = useSyncExternalStore(api.subscribe, api.snapshot, api.snapshot);
  const setSearch = useCallback((changes) => change((current) => ({ ...current, ...changes })), []);
  const selectSport = (sport) => setSearch({ sport, filters: defaults(sport) });
  const exit = () => (router.canGoBack() ? router.back() : router.replace("/(tabs)"));
  const player = (id) => getPlayerProfile(search.sport, search.area, id);
  return (
    <MatchContext.Provider
      value={{ ...search, api, state, setSearch, selectSport, tab, setTab, player, theme, reduced, exit }}
    >
      <Stack.Navigator
        screenOptions={{
          headerShown: false,
          animation: reduced ? "none" : "slide_from_right",
          contentStyle: { backgroundColor: theme.surface },
        }}
      >
        {Object.entries(screens).map(([name, component]) => (
          <Stack.Screen key={name} name={name} component={component} />
        ))}
      </Stack.Navigator>
    </MatchContext.Provider>
  );
}
