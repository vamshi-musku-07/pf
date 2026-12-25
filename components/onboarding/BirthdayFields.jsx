import { Ionicons } from "@expo/vector-icons";
import DateTimePicker, { DateTimePickerAndroid } from "@react-native-community/datetimepicker";
import { useRef, useState } from "react";
import { Keyboard, Modal, Platform, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { fonts } from "@/constants/typography";

export const EMPTY_BIRTHDAY = { day: "", month: "", year: "" };

const fields = [
  { name: "day", label: "Day", placeholder: "DD", length: 2 },
  { name: "month", label: "Month", placeholder: "MM", length: 2 },
  { name: "year", label: "Year", placeholder: "YYYY", length: 4 },
];

const pad = (value) => String(value).padStart(2, "0");
export const birthdayValue = ({ day, month, year }) => `${year}-${pad(month)}-${pad(day)}`;

export function birthdayError(parts) {
  if (!parts.day || !parts.month || parts.year.length !== 4) return null;
  const value = birthdayValue(parts);
  const date = new Date(`${value}T00:00:00.000Z`);
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== value) {
    return "Enter a valid date.";
  }

  const today = new Date().toISOString().slice(0, 10);
  if (value > today) return "Your date of birth must be in the past.";
  const age = Number(today.slice(0, 4)) - Number(parts.year)
    - Number(today.slice(5) < value.slice(5));
  if (age < 13) return "You must be at least 13 to use PlayFlash.";
  if (age > 120) return "Enter a date within the last 120 years.";
  return null;
}

export default function BirthdayFields({ value, onChange }) {
  const inputs = useRef([]);
  const [draftDate, setDraftDate] = useState(null);
  const error = birthdayError(value);

  const pick = (date) => {
    onChange({
      day: pad(date.getDate()),
      month: pad(date.getMonth() + 1),
      year: String(date.getFullYear()),
    });
  };

  const openCalendar = () => {
    Keyboard.dismiss();
    const today = new Date();
    const current = value.day && value.month && value.year.length === 4 && !error
      ? new Date(Number(value.year), Number(value.month) - 1, Number(value.day))
      : new Date(today.getFullYear() - 25, today.getMonth(), today.getDate());
    if (Platform.OS === "android") {
      DateTimePickerAndroid.open({
        value: current,
        mode: "date",
        maximumDate: today,
        onChange: (event, date) => {
          if (event.type === "set" && date) pick(date);
        },
      });
    } else {
      setDraftDate(current);
    }
  };

  return (
    <View>
      <View style={styles.fields}>
        {fields.map(({ name, label, placeholder, length }, index) => (
          <View key={name} style={styles.field}>
            <Text style={styles.label}>{label}</Text>
            <TextInput
              accessibilityLabel={`Birth ${name}`}
              ref={(input) => { inputs.current[index] = input; }}
              value={value[name]}
              onChangeText={(text) => {
                const digits = text.replace(/[^0-9]/g, "").slice(0, length);
                onChange({ ...value, [name]: digits });
                if (digits.length === length && value[name].length < length) {
                  inputs.current[index + 1]?.focus();
                }
              }}
              onSubmitEditing={() => inputs.current[index + 1]?.focus()}
              placeholder={placeholder}
              placeholderTextColor="#647067"
              inputMode="numeric"
              keyboardType="number-pad"
              returnKeyType={name === "year" ? "done" : "next"}
              submitBehavior={name === "year" ? "blurAndSubmit" : "submit"}
              selectTextOnFocus
              style={[styles.input, error && styles.invalid]}
            />
          </View>
        ))}
      </View>
      {error ? <Text accessibilityLiveRegion="polite" style={styles.error}>{error}</Text> : null}
      {(Platform.OS === "android" || Platform.OS === "ios") && (
        <Pressable accessibilityRole="button" onPress={openCalendar} style={styles.calendar}>
          <Ionicons name="calendar-outline" size={18} color="#31532D" />
          <Text style={styles.calendarText}>Choose from calendar</Text>
        </Pressable>
      )}
      {Platform.OS === "ios" && draftDate ? (
        <Modal transparent animationType="fade" onRequestClose={() => setDraftDate(null)}>
          <View style={styles.overlay}>
            <View accessibilityViewIsModal style={styles.sheet}>
              <DateTimePicker
                value={draftDate}
                mode="date"
                display="spinner"
                maximumDate={new Date()}
                themeVariant="light"
                onChange={(_, date) => date && setDraftDate(date)}
              />
              <View style={styles.actions}>
                <Pressable accessibilityRole="button" style={styles.calendar} onPress={() => setDraftDate(null)}>
                  <Text style={styles.calendarText}>Cancel</Text>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  style={[styles.calendar, styles.done]}
                  onPress={() => { pick(draftDate); setDraftDate(null); }}
                >
                  <Text style={styles.doneLabel}>Done</Text>
                </Pressable>
              </View>
            </View>
          </View>
        </Modal>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  fields: { flexDirection: "row", gap: 10 },
  field: { flex: 1 },
  label: { color: "#081126", fontFamily: fonts.semiBold, fontSize: 13, marginBottom: 8 },
  input: {
    color: "#17261B",
    backgroundColor: "#F6F8F5",
    borderColor: "#D8E0D7",
    borderWidth: 1,
    borderRadius: 14,
    minHeight: 56,
    paddingHorizontal: 8,
    fontFamily: fonts.oswaldMedium,
    fontSize: 19,
    textAlign: "center",
  },
  invalid: { borderColor: "#B42318" },
  error: { color: "#B42318", fontFamily: fonts.semiBold, fontSize: 13, marginTop: 10 },
  calendar: {
    alignSelf: "flex-start",
    minHeight: 44,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 8,
    marginTop: 8,
  },
  calendarText: { color: "#31532D", fontFamily: fonts.semiBold, fontSize: 14 },
  overlay: { flex: 1, justifyContent: "center", padding: 20, backgroundColor: "#17261B66" },
  sheet: { alignSelf: "center", width: "100%", maxWidth: 400, backgroundColor: "#FFFFFF", borderRadius: 24, padding: 16 },
  actions: { flexDirection: "row", justifyContent: "space-between", gap: 12 },
  done: { backgroundColor: "#9AEA62", borderRadius: 16, paddingHorizontal: 24 },
  doneLabel: { color: "#081126", fontFamily: fonts.oswaldBold, fontSize: 16, letterSpacing: 0.5 },
});
