import { Ionicons } from "@expo/vector-icons";
import { BlurView } from "expo-blur";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  Dimensions,
  Image,
  Modal,
  PanResponder,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { fonts } from "@/constants/typography";

const FONT = {
  heading: fonts.oswaldSemiBold,
  title: fonts.oswaldMedium,
  side: fonts.semiBold,
  sideBold: fonts.bold,
  body: fonts.regular,
};

const SCREEN_H = Dimensions.get("window").height;
const SHEET_H = Math.round(SCREEN_H * 0.88);

const C = {
  sheet: "#1A1A1C",
  grabber: "#5C5C62",
  chipBorder: "#5A5A60",
  text: "#FFFFFF",
  textMuted: "#A1A1AA",
  accent: "#8B5CF6",
  accentSoft: "rgba(139, 92, 246, 0.16)",
  closeBg: "#2C2C30",
  applyBg: "#F4F4F5",
  applyText: "#111111",
  track: "#3F3F46",
  divider: "#2A2A2E",
};

const ICONS = {
  any: require("@/assets/images/events/filters/filter-time-any.png"),
  morning: require("@/assets/images/events/filters/filter-time-morning.png"),
  afternoon: require("@/assets/images/events/filters/filter-time-afternoon.png"),
  night: require("@/assets/images/events/filters/filter-time-night.png"),
  venueAny: require("@/assets/images/events/filters/filter-venue-any.png"),
  online: require("@/assets/images/events/filters/filter-venue-online.png"),
  inperson: require("@/assets/images/events/filters/filter-venue-inperson.png"),
};

const TIME_OF_DAY = [
  { key: "any", label: "Any time", icon: ICONS.any },
  { key: "morning", label: "Morning", icon: ICONS.morning },
  { key: "afternoon", label: "Afternoon", icon: ICONS.afternoon },
  { key: "night", label: "Night", icon: ICONS.night },
];

const VENUES = [
  { key: "any", label: "Any venue", icon: ICONS.venueAny, keepColor: true },
  { key: "online", label: "Online", icon: ICONS.online },
  { key: "inperson", label: "In person", icon: ICONS.inperson },
];

const DATES = [
  { key: "upcoming", label: "Upcoming" },
  { key: "starting_soon", label: "Starting soon" },
  { key: "today", label: "Today" },
  { key: "tomorrow", label: "Tomorrow" },
  { key: "weekend", label: "Weekend" },
  { key: "next_week", label: "Next week" },
  { key: "next_weekend", label: "Next weekend" },
  { key: "choose", label: "Choose dates" },
];

const ATTENDANCE = [
  { key: "any", label: "Any size" },
  { key: "1_9", label: "1-9 attendees" },
  { key: "10_20", label: "10-20 attendees" },
  { key: "20_50", label: "20-50 attendees" },
  { key: "50_100", label: "50-100 attendees" },
  { key: "100_plus", label: "100+ attendees" },
];

const DISTANCE_MAX = 100;
const THUMB = 24;

const defaultFilters = {
  timeOfDay: "any",
  venue: "any",
  distanceKm: DISTANCE_MAX,
  date: "upcoming",
  attendance: "any",
};

function FilterIcon({ source, active, size = 18, keepColor }) {
  return (
    <Image
      source={source}
      style={{
        width: size,
        height: size,
        tintColor: keepColor ? undefined : active ? C.accent : "#FFFFFF",
      }}
      resizeMode="contain"
    />
  );
}

function OutlineChip({ label, icon, active, onPress }) {
  return (
    <TouchableOpacity
      onPress={onPress}
      activeOpacity={0.85}
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: 8,
        paddingHorizontal: 14,
        height: 40,
        borderRadius: 999,
        borderWidth: 1.5,
        borderColor: active ? C.accent : C.chipBorder,
        backgroundColor: active ? C.accentSoft : "transparent",
        marginRight: 8,
        marginBottom: 10,
      }}
    >
      {icon ? <FilterIcon source={icon} active={active} size={17} /> : null}
      <Text style={{ color: active ? C.accent : C.text, fontSize: 14, fontFamily: FONT.side }}>
        {label}
      </Text>
    </TouchableOpacity>
  );
}

function FilledChip({ label, active, onPress }) {
  return (
    <TouchableOpacity
      onPress={onPress}
      activeOpacity={0.85}
      style={{
        paddingHorizontal: 16,
        height: 40,
        borderRadius: 999,
        borderWidth: active ? 0 : 1.5,
        borderColor: C.chipBorder,
        backgroundColor: active ? C.accent : "transparent",
        alignItems: "center",
        justifyContent: "center",
        marginRight: 8,
        marginBottom: 10,
      }}
    >
      <Text style={{ color: C.text, fontSize: 14, fontFamily: FONT.side }}>{label}</Text>
    </TouchableOpacity>
  );
}

function DistanceSlider({ value, onChange, onDragStateChange }) {
  const trackRef = useRef(null);
  const trackLeft = useRef(0);
  const trackWidth = useRef(0);
  const [width, setWidth] = useState(0);
  const [local, setLocal] = useState(value);
  const dragging = useRef(false);

  useEffect(() => {
    if (!dragging.current) setLocal(value);
  }, [value]);

  const applyX = useCallback(
    (pageX) => {
      const w = trackWidth.current;
      if (!w) return;
      const x = pageX - trackLeft.current;
      const r = Math.max(0, Math.min(1, x / w));
      const km = Math.round(r * DISTANCE_MAX);
      setLocal(km);
      onChange(km);
    },
    [onChange],
  );

  const measureTrack = useCallback(() => {
    trackRef.current?.measureInWindow?.((x, _y, w) => {
      trackLeft.current = x;
      trackWidth.current = w;
      setWidth(w);
    });
  }, []);

  const pan = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onStartShouldSetPanResponderCapture: () => true,
      onMoveShouldSetPanResponderCapture: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: (e) => {
        dragging.current = true;
        onDragStateChange?.(true);
        measureTrack();
        applyX(e.nativeEvent.pageX);
      },
      onPanResponderMove: (e) => {
        applyX(e.nativeEvent.pageX);
      },
      onPanResponderRelease: () => {
        dragging.current = false;
        onDragStateChange?.(false);
      },
      onPanResponderTerminate: () => {
        dragging.current = false;
        onDragStateChange?.(false);
      },
    }),
  ).current;

  const ratio = Math.max(0, Math.min(1, local / DISTANCE_MAX));
  const thumbX = ratio * Math.max(width - THUMB, 0);
  const label = local >= DISTANCE_MAX ? "Any distance" : `${local} km`;

  return (
    <View>
      <View
        style={{
          flexDirection: "row",
          alignItems: "baseline",
          justifyContent: "space-between",
          marginBottom: 18,
        }}
      >
        <Text style={styles.sectionTitle}>Distance</Text>
        <Text style={{ color: C.textMuted, fontSize: 14, fontFamily: FONT.body }}>{label}</Text>
      </View>
      <View
        ref={trackRef}
        collapsable={false}
        onLayout={measureTrack}
        style={{ height: 40, justifyContent: "center", paddingVertical: 8 }}
        {...pan.panHandlers}
      >
        <View style={{ height: 5, borderRadius: 3, backgroundColor: C.track, overflow: "hidden" }}>
          <View style={{ width: `${ratio * 100}%`, height: "100%", backgroundColor: C.accent }} />
        </View>
        <View
          pointerEvents="none"
          style={{
            position: "absolute",
            left: thumbX,
            top: 8,
            width: THUMB,
            height: THUMB,
            borderRadius: THUMB / 2,
            backgroundColor: "#FFFFFF",
            shadowColor: "#000",
            shadowOpacity: 0.3,
            shadowRadius: 5,
            shadowOffset: { width: 0, height: 2 },
            elevation: 4,
          }}
        />
      </View>
    </View>
  );
}

function Section({ title, children, isLast, tight }) {
  return (
    <View style={{ marginBottom: isLast ? 8 : 0 }}>
      {title ? <Text style={styles.sectionTitle}>{title}</Text> : null}
      <View style={{ marginTop: title ? (tight ? 10 : 14) : 0 }}>{children}</View>
      {!isLast ? (
        <View style={[styles.divider, tight && styles.dividerTight]} />
      ) : (
        <View style={{ height: 12 }} />
      )}
    </View>
  );
}

export default function EventsFiltersSheet({ visible, onClose, value, onApply }) {
  const insets = useSafeAreaInsets();
  const [draft, setDraft] = useState({ ...defaultFilters, ...(value || {}) });
  const [scrollEnabled, setScrollEnabled] = useState(true);

  useEffect(() => {
    if (visible) setDraft({ ...defaultFilters, ...(value || {}) });
  }, [visible, value]);

  const setField = (key, v) => setDraft((prev) => ({ ...prev, [key]: v }));

  return (
    <Modal
      visible={!!visible}
      transparent
      animationType="slide"
      onRequestClose={onClose}
      statusBarTranslucent
    >
      <View style={{ flex: 1, justifyContent: "flex-end" }}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose}>
          <BlurView
            intensity={Platform.OS === "ios" ? 40 : 55}
            tint="dark"
            style={StyleSheet.absoluteFill}
          />
          <View style={[StyleSheet.absoluteFill, { backgroundColor: "rgba(0,0,0,0.4)" }]} />
        </Pressable>

        <View
          style={{
            height: SHEET_H,
            backgroundColor: C.sheet,
            borderTopLeftRadius: 22,
            borderTopRightRadius: 22,
            overflow: "hidden",
            paddingBottom: Math.max(insets.bottom, 10),
          }}
        >
          <View style={{ alignItems: "center", paddingTop: 10, paddingBottom: 4 }}>
            <View style={{ width: 36, height: 4, borderRadius: 2, backgroundColor: C.grabber }} />
          </View>

          <View style={{ height: 44, alignItems: "center", justifyContent: "center", marginBottom: 2 }}>
            <Text style={{ color: C.text, fontSize: 18, fontFamily: FONT.title, letterSpacing: 0.3 }}>
              Filters
            </Text>
            <TouchableOpacity
              onPress={onClose}
              hitSlop={8}
              style={{
                position: "absolute",
                right: 16,
                width: 32,
                height: 32,
                borderRadius: 16,
                backgroundColor: C.closeBg,
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <Ionicons name="close" size={17} color={C.text} />
            </TouchableOpacity>
          </View>

          <ScrollView
            style={{ flex: 1 }}
            scrollEnabled={scrollEnabled}
            contentContainerStyle={{ paddingHorizontal: 18, paddingTop: 10, paddingBottom: 28 }}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
          >
            <Section title="Time of day" tight>
              <View style={{ flexDirection: "row", flexWrap: "wrap" }}>
                {TIME_OF_DAY.map((item) => (
                  <OutlineChip
                    key={item.key}
                    label={item.label}
                    icon={item.icon}
                    active={draft.timeOfDay === item.key}
                    onPress={() => setField("timeOfDay", item.key)}
                  />
                ))}
              </View>
            </Section>

            <Section title="Venue" tight>
              <View style={{ flexDirection: "row", gap: 10 }}>
                {VENUES.map((v) => {
                  const active = draft.venue === v.key;
                  return (
                    <TouchableOpacity
                      key={v.key}
                      onPress={() => setField("venue", v.key)}
                      activeOpacity={0.88}
                      style={{
                        flex: 1,
                        height: 100,
                        borderRadius: 18,
                        borderWidth: 1.5,
                        borderColor: active ? C.accent : C.chipBorder,
                        backgroundColor: active ? C.accentSoft : "transparent",
                        alignItems: "center",
                        justifyContent: "center",
                        paddingHorizontal: 4,
                        gap: 10,
                      }}
                    >
                      <FilterIcon
                        source={v.icon}
                        active={active}
                        size={28}
                        keepColor={v.keepColor}
                      />
                      <Text
                        style={{
                          color: active ? C.accent : C.text,
                          fontSize: 13,
                          fontFamily: FONT.side,
                          textAlign: "center",
                        }}
                      >
                        {v.label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </Section>

            <Section tight>
              <DistanceSlider
                value={Number(draft.distanceKm) || DISTANCE_MAX}
                onChange={(km) => setField("distanceKm", km)}
                onDragStateChange={(dragging) => setScrollEnabled(!dragging)}
              />
            </Section>

            <Section title="Date">
              <View style={{ flexDirection: "row", flexWrap: "wrap" }}>
                {DATES.map((item) => (
                  <FilledChip
                    key={item.key}
                    label={item.label}
                    active={draft.date === item.key}
                    onPress={() => setField("date", item.key)}
                  />
                ))}
              </View>
            </Section>

            <Section title="Attendance size" isLast>
              <View style={{ flexDirection: "row", flexWrap: "wrap" }}>
                {ATTENDANCE.map((item) => (
                  <FilledChip
                    key={item.key}
                    label={item.label}
                    active={draft.attendance === item.key}
                    onPress={() => setField("attendance", item.key)}
                  />
                ))}
              </View>
            </Section>
          </ScrollView>

          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "space-between",
              paddingHorizontal: 18,
              paddingTop: 12,
            }}
          >
            <TouchableOpacity onPress={() => setDraft({ ...defaultFilters })} hitSlop={8}>
              <Text style={{ color: C.accent, fontSize: 16, fontFamily: FONT.sideBold }}>
                Clear all
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              activeOpacity={0.9}
              onPress={() => {
                onApply?.(draft);
                onClose?.();
              }}
              style={{
                height: 48,
                paddingHorizontal: 22,
                borderRadius: 999,
                backgroundColor: C.applyBg,
                alignItems: "center",
                justifyContent: "center",
                alignSelf: "flex-end",
              }}
            >
              <Text style={{ color: C.applyText, fontSize: 15, fontFamily: FONT.sideBold }}>
                Apply filters
              </Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  sectionTitle: {
    color: C.text,
    fontSize: 20,
    fontFamily: FONT.heading,
    letterSpacing: 0.2,
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: C.divider,
    marginTop: 28,
    marginBottom: 30,
  },
  dividerTight: {
    marginTop: 14,
    marginBottom: 16,
  },
});


export { defaultFilters as EXPLORE_FILTER_DEFAULTS };
