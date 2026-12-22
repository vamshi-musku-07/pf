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
  const initialVenueId = String(params.venueId || "").trim();
  const initialVenue = (() => {
    if (!params.venueData) return null;
    try {
      return JSON.parse(String(params.venueData));
    } catch {
      return null;
    }
  })();
  // Opening a specific venue from Home search → land on courts + detail, not search tab
  const initialTab = initialVenueId
    ? "courts"
    : String(params.tab || "courts");
  const initialSearchQuery = String(params.q || params.search || "").trim();

  return (
    <CourtsAuthProvider>
      <PlaceProvider>
        <VenueDetailProvider initialVenue={initialVenue}>
          <StatusBar barStyle={isDark ? "light-content" : "dark-content"} />
          <PlayScreen
            onClose={() => goBackTo(router, backTo, BACK_TO_HOME)}
            initialTab={initialTab}
            initialSearchQuery={initialSearchQuery}
            initialVenueId={initialVenue ? "" : initialVenueId}
          />
          <VenueDetailScreen />
        </VenueDetailProvider>
      </PlaceProvider>
    </CourtsAuthProvider>
  );
}
