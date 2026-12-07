import { Text, View } from "react-native";
import { fonts } from "@/constants/typography";
import { LUMA } from "@/components/events/EventsHome";

/**
 * Web stub — react-native-maps is native-only and must not be imported on web.
 */
export default function EventsMapView({ visible, onClose }) {
  if (!visible) return null;
  return (
    <View
      style={{
        flex: 1,
        backgroundColor: LUMA.bg,
        alignItems: "center",
        justifyContent: "center",
        padding: 24,
      }}
    >
      <Text style={{ color: "#fff", fontSize: 16, fontFamily: fonts.semiBold, textAlign: "center" }}>
        Map view is available in the mobile app.
      </Text>
      {typeof onClose === "function" ? (
        <Text
          onPress={onClose}
          style={{ color: LUMA.accent, marginTop: 16, fontFamily: fonts.semiBold }}
        >
          Close
        </Text>
      ) : null}
    </View>
  );
}
