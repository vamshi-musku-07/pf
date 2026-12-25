import { Platform, StyleSheet, Text, TouchableOpacity } from "react-native";
import { IosSpinner } from "@/components/posts/CourtGameJoinSheet";
import { colors, spacing } from "@/constants/theme";
import { fonts } from "@/constants/typography";

export default function PrimaryButton({ label, onPress, disabled = false, loading = false }) {
  return (
    <TouchableOpacity
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      disabled={disabled || loading}
      activeOpacity={0.88}
      style={[styles.button, disabled && { opacity: 0.55 }]}
    >
      {loading ? (
        <IosSpinner size={20} color={colors.foreground} />
      ) : (
        <Text style={styles.label}>{label}</Text>
      )}
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  button: {
    minHeight: 60,
    borderRadius: spacing[4],
    backgroundColor: colors.appGreen,
    alignItems: "center",
    justifyContent: "center",
    ...Platform.select({
      ios: {
        shadowColor: "#00B665",
        shadowOffset: { width: 0, height: 8 },
        shadowOpacity: 0.25,
        shadowRadius: 14,
      },
      android: { elevation: 4 },
    }),
  },
  label: {
    color: colors.foreground,
    fontSize: 17,
    fontFamily: fonts.oswaldBold,
    letterSpacing: 0.5,
    textAlign: "center",
  },
});
