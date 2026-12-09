import { StatusBar } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import PlayScreen from "@/components/courts/PlayScreen";
import VenueDetailScreen from "@/components/courts/VenueDetailScreen";
import { VenueDetailProvider } from "@/components/courts/VenueDetailContext";
import { CourtsAuthProvider } from "@/components/courts/useCourtsAuth";
import { PlaceProvider } from "@/components/courts/PlaceContext";
import { useAppearance } from "@/context/AppearanceContext";
import { goBackTo, getBackToParam, BACK_TO_HOME } from "@/lib/navigationBack";

export default function CourtsScreen() {
  const router = useRouter();
  const params = useLocalSearchParams();
  const backTo = getBackToParam(params);
  const { isDark } = useAppearance();

  return (
    <CourtsAuthProvider>
      <PlaceProvider>
        <VenueDetailProvider>
          <StatusBar barStyle={isDark ? "light-content" : "dark-content"} />
          <PlayScreen onClose={() => goBackTo(router, backTo, BACK_TO_HOME)} />
          <VenueDetailScreen />
        </VenueDetailProvider>
      </PlaceProvider>
    </CourtsAuthProvider>
  );
}
