import { useState } from "react";
import { Platform, Text, TouchableOpacity, View } from "react-native";
import DateTimePicker, { DateTimePickerAndroid } from "@react-native-community/datetimepicker";
import { Ionicons } from "@expo/vector-icons";
import { FONT } from "@/app/team/teamTypography";
import { whenLabel } from "./opponentUi";

const nextRoundHour = () => {
  const d = new Date(Date.now() + 24 * 60 * 60 * 1000);
  d.setMinutes(0, 0, 0);
  return d;
};

/** Optional date + time. Android uses the system dialogs (date, then time); iOS shows an inline picker. */
export default function DateTimeField({ value, onChange, label = "Proposed time (optional)", isDark, T }) {
  const [iosOpen, setIosOpen] = useState(false);
  const current = value ? new Date(value) : nextRoundHour();

  const open = () => {
    if (Platform.OS === "android") {
      DateTimePickerAndroid.open({
        value: current,
        mode: "date",
        minimumDate: new Date(),
        onChange: (e, date) => {
          if (e.type !== "set" || !date) return;
          DateTimePickerAndroid.open({
            value: date,
            mode: "time",
            onChange: (e2, time) => {
              if (e2.type !== "set" || !time) return;
              const merged = new Date(date);
              merged.setHours(time.getHours(), time.getMinutes(), 0, 0);
              onChange(merged);
            },
          });
        },
      });
    } else {
      if (!value) onChange(current);
      setIosOpen((v) => !v);
    }
  };

  const border = isDark ? T.border : "#E5E7EB";
  return (
    <View style={{ marginBottom: 12 }}>
      <Text style={{ fontFamily: FONT.headingSemi, fontSize: 12, color: isDark ? T.textMuted : "#6B7280", marginBottom: 6 }}>
        {label.toUpperCase()}
      </Text>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        <TouchableOpacity
          onPress={open}
          accessibilityRole="button"
          style={{
            flex: 1,
            flexDirection: "row",
            alignItems: "center",
            gap: 8,
            borderWidth: 1,
            borderColor: border,
            borderRadius: 12,
            paddingHorizontal: 12,
            paddingVertical: 11,
            backgroundColor: isDark ? T.inputBg : "#F9FAFB",
          }}
        >
          <Ionicons name="calendar-outline" size={16} color={isDark ? T.textDim : "#6B7280"} />
          <Text style={{ fontFamily: FONT.body, color: value ? (isDark ? T.text : "#111827") : isDark ? T.textMuted : "#9CA3AF" }}>
            {value ? whenLabel(value) : "Pick a date & time"}
          </Text>
        </TouchableOpacity>
        {value ? (
          <TouchableOpacity onPress={() => { onChange(null); setIosOpen(false); }} hitSlop={8} accessibilityLabel="Clear proposed time">
            <Ionicons name="close-circle" size={20} color={isDark ? T.textMuted : "#9CA3AF"} />
          </TouchableOpacity>
        ) : null}
      </View>
      {Platform.OS === "ios" && iosOpen ? (
        <DateTimePicker
          value={current}
          mode="datetime"
          display="inline"
          minimumDate={new Date()}
          onChange={(_, date) => date && onChange(date)}
          themeVariant={isDark ? "dark" : "light"}
        />
      ) : null}
    </View>
  );
}
