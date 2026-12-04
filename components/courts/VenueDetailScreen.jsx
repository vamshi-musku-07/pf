import { Ionicons } from "@expo/vector-icons";
import { Modal, Pressable, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import VenueDetailPage from "./VenueDetailPage";
import VenueSlotsScreen from "./VenueSlotsScreen";
import { useVenueDetail } from "./VenueDetailContext";
import { useHomeTheme } from "./usePlayTheme";

export default function VenueDetailScreen() {
  const insets = useSafeAreaInsets();
  const { colors, dark } = useHomeTheme();
  const { playlist, selectedIndex, closeVenue, slotsVenue, closeSlots } = useVenueDetail();
  const venue = playlist[selectedIndex];

  if (!venue) {
    return null;
  }

  return (
    <Modal
      visible
      animationType="slide"
      onRequestClose={slotsVenue ? closeSlots : closeVenue}
      statusBarTranslucent
      presentationStyle="fullScreen"
    >
      <View style={[styles.root, dark({ backgroundColor: colors.bg })]}>
        <VenueDetailPage venue={venue} />

        {!slotsVenue ? (
        <View pointerEvents="box-none" style={[styles.topBar, { paddingTop: insets.top + 8 }]}>
          <Pressable
            onPress={closeVenue}
            style={({ pressed }) => [styles.overlayButton, pressed && styles.overlayButtonPressed]}
          >
            <Ionicons name="chevron-back" size={24} color="#FFFFFF" />
          </Pressable>
        </View>
        ) : null}

        {slotsVenue ? <VenueSlotsScreen venue={slotsVenue} onClose={closeSlots} /> : null}
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: "#FFFFFF" },
  topBar: {
    position: "absolute",
    top: 0,
    left: 0,
    zIndex: 20,
    elevation: 20,
    paddingHorizontal: 16,
    paddingBottom: 8 },
  overlayButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(0,0,0,0.35)" },
  overlayButtonPressed: {
    opacity: 0.8 } });
