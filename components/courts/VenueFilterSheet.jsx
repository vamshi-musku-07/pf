import { Ionicons } from "@expo/vector-icons";
import { BlurView } from "expo-blur";
import { useEffect, useState } from "react";
import { Dimensions, Modal, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  COURT_OPTIONS,
  EMPTY_FILTERS,
  RATING_OPTIONS,
  SORT_OPTIONS,
  SPORT_OPTIONS } from "./venueFilters";
import { useHomeTheme } from "./usePlayTheme";
import Text, { FONT } from "./PlayText";

const ACCENT = "#FF005B";
const SHEET_HEIGHT = Math.min(560, Math.round(Dimensions.get("window").height * 0.74));
const SECTIONS = [
  { id: "sort", label: "Sort by" },
  { id: "sports", label: "Sports" },
  { id: "court", label: "Court Type" },
  { id: "rating", label: "Rating" },
];

function toggleValue(list, value) {
  return list.includes(value) ? list.filter((item) => item !== value) : [...list, value];
}

export default function VenueFilterSheet({ visible, value, onClose, onApply, onClear }) {
  const insets = useSafeAreaInsets();
  const { colors, isDark } = useHomeTheme();
  const [draft, setDraft] = useState(value || EMPTY_FILTERS);
  const [section, setSection] = useState("sort");
  const sheet = isDark ? "#16161A" : "#FFFFFF";
  const rail = isDark ? "#101012" : "#F3F4F6";
  const panel = isDark ? "#222228" : "#F7F7F8";
  const line = isDark ? "rgba(255,255,255,0.08)" : "#E5E7EB";
  const ink = isDark ? "#FFFFFF" : colors.text;
  const muted = isDark ? "#A1A1AA" : colors.textSecondary;

  useEffect(() => {
    if (!visible) return;
    setDraft(value || EMPTY_FILTERS);
    setSection("sort");
  }, [visible, value]);

  return (
    <Modal visible={visible} transparent animationType="fade" statusBarTranslucent onRequestClose={onClose}>
      <View style={styles.fill}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose}>
          <BlurView
            intensity={80}
            tint="dark"
            experimentalBlurMethod="dimezisBlurView"
            style={StyleSheet.absoluteFill}
          />
          <View style={styles.dim} />
        </Pressable>
        <View style={[styles.sheet, { height: SHEET_HEIGHT, backgroundColor: sheet, paddingBottom: Math.max(insets.bottom, 12) }]}>
          <View style={styles.head}>
            <Text style={[styles.title, { color: ink }]}>Filter by</Text>
            <Pressable onPress={onClose} hitSlop={10} style={styles.close}>
              <Ionicons name="close" size={22} color={ink} />
            </Pressable>
          </View>

          <View style={styles.body}>
            <View style={[styles.rail, { backgroundColor: rail }]}>
              {SECTIONS.map((item) => {
                const on = section === item.id;
                return (
                  <Pressable
                    key={item.id}
                    onPress={() => setSection(item.id)}
                    style={[styles.railItem, on && { backgroundColor: panel }]}
                  >
                    {on ? <View style={styles.railBar} /> : null}
                    <Text style={[styles.railText, { color: on ? ink : muted }]}>{item.label}</Text>
                  </Pressable>
                );
              })}
            </View>

            <ScrollView
              style={[styles.panel, { backgroundColor: panel }]}
              contentContainerStyle={styles.panelContent}
              showsVerticalScrollIndicator={false}
            >
              {section === "sort"
                ? SORT_OPTIONS.map((option) => (
                    <Pressable
                      key={option.id}
                      style={styles.option}
                      onPress={() =>
                        setDraft((current) => ({
                          ...current,
                          sort: current.sort === option.id ? null : option.id }))
                      }
                    >
                      <Radio on={draft.sort === option.id} />
                      <Text style={[styles.optionText, { color: ink }]}>{option.label}</Text>
                    </Pressable>
                  ))
                : null}
              {section === "sports"
                ? SPORT_OPTIONS.map((option) => (
                    <Pressable
                      key={option}
                      style={styles.option}
                      onPress={() =>
                        setDraft((current) => ({ ...current, sports: toggleValue(current.sports, option) }))
                      }
                    >
                      <Check on={draft.sports.includes(option)} />
                      <Text style={[styles.optionText, { color: ink }]}>{option}</Text>
                    </Pressable>
                  ))
                : null}
              {section === "court"
                ? COURT_OPTIONS.map((option) => (
                    <Pressable
                      key={option}
                      style={styles.option}
                      onPress={() =>
                        setDraft((current) => ({ ...current, courts: toggleValue(current.courts, option) }))
                      }
                    >
                      <Check on={draft.courts.includes(option)} />
                      <Text style={[styles.optionText, { color: ink }]}>{option}</Text>
                    </Pressable>
                  ))
                : null}
              {section === "rating"
                ? RATING_OPTIONS.map((option) => (
                    <Pressable
                      key={option.id}
                      style={styles.option}
                      onPress={() =>
                        setDraft((current) => ({
                          ...current,
                          rating: current.rating === option.id ? null : option.id }))
                      }
                    >
                      <Radio on={draft.rating === option.id} />
                      <Text style={[styles.optionText, { color: ink }]}>{option.label}</Text>
                    </Pressable>
                  ))
                : null}
            </ScrollView>
          </View>

          <View style={[styles.footer, { borderTopColor: line }]}>
            <Pressable
              onPress={() => {
                setDraft(EMPTY_FILTERS);
                onClear();
              }}
              hitSlop={8}
              style={styles.clear}
            >
              <Text style={[styles.clearText, { color: ink }]}>Clear all</Text>
            </Pressable>
            <Pressable
              onPress={() => onApply(draft)}
              style={[styles.apply, { backgroundColor: isDark ? "#FFFFFF" : "#111111" }]}
            >
              <Text style={[styles.applyText, { color: isDark ? "#111111" : "#FFFFFF" }]}>Apply</Text>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

function Radio({ on }) {
  return (
    <View style={[styles.radio, { borderColor: on ? ACCENT : "#8B8B93" }]}>
      {on ? <View style={styles.radioDot} /> : null}
    </View>
  );
}

function Check({ on }) {
  return (
    <View style={[styles.check, { borderColor: on ? ACCENT : "#8B8B93", backgroundColor: on ? ACCENT : "transparent" }]}>
      {on ? <Ionicons name="checkmark" size={14} color="#FFFFFF" /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: {
    flex: 1,
    justifyContent: "flex-end" },
  dim: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "rgba(0,0,0,0.72)" },
  sheet: {
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    paddingTop: 16 },
  head: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 18,
    paddingBottom: 12 },
  title: {
    flex: 1,
    fontSize: 18,
    fontFamily: FONT.heading,
    letterSpacing: 0.2 },
  close: {
    width: 32,
    height: 32,
    alignItems: "center",
    justifyContent: "center" },
  body: {
    flex: 1,
    flexDirection: "row",
    paddingLeft: 8,
    paddingRight: 12,
    minHeight: 280 },
  rail: {
    width: 112,
    borderTopLeftRadius: 16,
    overflow: "hidden",
    paddingTop: 6 },
  railItem: {
    minHeight: 48,
    justifyContent: "center",
    paddingHorizontal: 12 },
  railBar: {
    position: "absolute",
    left: 0,
    top: 10,
    bottom: 10,
    width: 3,
    borderRadius: 2,
    backgroundColor: ACCENT },
  railText: {
    fontSize: 13 },
  panel: {
    flex: 1,
    marginLeft: 8,
    borderRadius: 16 },
  panelContent: {
    paddingVertical: 8,
    paddingHorizontal: 12 },
  option: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    minHeight: 44 },
  optionText: {
    flex: 1,
    fontSize: 15 },
  radio: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 1.5,
    alignItems: "center",
    justifyContent: "center" },
  radioDot: {
    width: 12,
    height: 12,
    borderRadius: 6,
    backgroundColor: ACCENT },
  check: {
    width: 22,
    height: 22,
    borderRadius: 6,
    borderWidth: 1.5,
    alignItems: "center",
    justifyContent: "center" },
  footer: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 18,
    paddingTop: 14,
    marginTop: 8,
    borderTopWidth: StyleSheet.hairlineWidth },
  clear: {
    paddingVertical: 8 },
  clearText: {
    fontSize: 16,
    textDecorationLine: "underline" },
  apply: {
    minWidth: 148,
    height: 48,
    borderRadius: 24,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 28 },
  applyText: {
    fontSize: 16 } });
