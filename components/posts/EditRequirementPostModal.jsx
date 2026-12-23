import { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Dimensions,
  Modal,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { fonts } from "@/constants/typography";
import {
  buildCourtGamePostContent,
  buildOpponentWantedPostContent,
  parseCourtGamePostContent,
  parseOpponentWantedPostContent,
} from "@/lib/courtGamePostFormat";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import useKeyboardInset from "@/hooks/useKeyboardInset";
import { scrollSheetToField } from "@/components/KeyboardBottomSheet";
import SportChipPicker from "@/components/opponents/SportChipPicker";
import { canonicalSport } from "@/components/opponents/opponentUi";

const WINDOW_HEIGHT = Dimensions.get("window").height;
const LEVELS = ["Casual", "Intermediate", "Competitive"];

/** Returns { kind: "players" | "opponent", data } when a post is a structured requirement post, else null. */
export function parseRequirementPost(post) {
  const raw = String(post?.content || "").trim();
  if (!raw) return null;
  const players = parseCourtGamePostContent(raw);
  if (players) return { kind: "players", data: players };
  const opponent = parseOpponentWantedPostContent(raw);
  if (opponent) return { kind: "opponent", data: opponent };
  return null;
}

export default function EditRequirementPostModal({
  visible,
  post,
  parsed,
  saving,
  onClose,
  onSave,
  theme,
  accentColor = "#00B665",
}) {
  const isPlayers = parsed?.kind === "players";
  const isOpponent = parsed?.kind === "opponent";
  const insets = useSafeAreaInsets();
  const keyboardHeight = useKeyboardInset();
  const scrollRef = useRef(null);
  const fieldY = useRef({});
  const onFieldLayout = (key) => (e) => {
    fieldY.current[key] = e.nativeEvent.layout.y;
  };
  const onFieldFocus = (key) => () => scrollSheetToField(scrollRef, fieldY.current[key]);

  const [playersNeeded, setPlayersNeeded] = useState(1);
  const [sport, setSport] = useState("");
  const [venue, setVenue] = useState("");
  const [when, setWhen] = useState("");
  const [location, setLocation] = useState("");
  const [level, setLevel] = useState("");
  const [note, setNote] = useState("");

  useEffect(() => {
    if (!visible || !parsed) return;
    const d = parsed.data || {};
    if (parsed.kind === "players") {
      setPlayersNeeded(Math.max(1, Number(d.playersNeeded) || 1));
      setSport(d.sport || "");
      setVenue(d.venue || "");
      setWhen(d.when || "");
      setLocation(d.location || "");
      setLevel("");
      setNote(d.description || "");
    } else {
      setPlayersNeeded(1);
      setSport(d.sport ? canonicalSport(d.sport) : "");
      setVenue(d.venue || "");
      setWhen(d.when || "");
      setLocation("");
      setLevel(d.level || "");
      setNote(d.note || "");
    }
  }, [visible, post?._id, parsed]);

  if (!visible || !parsed) return null;

  const bg = theme.surface;
  const border = theme.border;
  const text = theme.text;
  const muted = theme.textMuted;
  const inputBg = theme.inputBg;
  const placeholder = theme.placeholder;

  const labelStyle = {
    color: muted,
    fontSize: 11,
    fontWeight: "700",
    letterSpacing: 0.6,
    marginBottom: 6,
    marginTop: 12,
    fontFamily: fonts.semiBold,
  };

  const inputStyle = {
    color: text,
    fontSize: 15,
    backgroundColor: inputBg,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderWidth: 1,
    borderColor: border,
    fontFamily: fonts.regular,
  };

  const handleSave = () => {
    if (saving) return;
    const d = parsed.data || {};
    if (isPlayers) {
      const nextContent = buildCourtGamePostContent({
        sport: sport.trim() || d.sport || "Team Game",
        venueName: venue.trim() || d.venue || "Team",
        courtName: "",
        dateDisplay: when.trim(),
        timeRange: "",
        playersGoing: Math.max(1, Number(d.playersGoing) || 1),
        playersNeeded: Math.min(50, Math.max(1, Number(playersNeeded) || 1)),
        area: location.trim(),
        city: "",
        description: note.trim(),
        endsAtMs: d.endsAtMs,
        bookingRef: d.bookingRef,
      });
      onSave?.(nextContent);
      return;
    }

    if (isOpponent) {
      const nextContent = buildOpponentWantedPostContent({
        sport: sport.trim() || d.sport || "",
        teamName: d.teamName || "",
        teamId: d.teamId || "",
        teamCode: d.teamCode || "",
        status: d.status,
        when: when.trim(),
        endsAtMs: d.endsAtMs,
        venue: venue.trim(),
        level: level.trim(),
        note: note.trim(),
      });
      onSave?.(nextContent);
    }
  };

  const keyboardOpen = keyboardHeight > 0;
  const cardMaxHeight = keyboardOpen
    ? Math.max(260, WINDOW_HEIGHT - insets.top - keyboardHeight - 36)
    : WINDOW_HEIGHT * 0.88;

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose} statusBarTranslucent>
      <View
        style={{
          flex: 1,
          backgroundColor: theme.overlay,
          justifyContent: keyboardOpen ? "flex-end" : "center",
          paddingHorizontal: 18,
          paddingTop: insets.top + 12,
          paddingBottom: keyboardOpen ? keyboardHeight + 12 : insets.bottom + 12,
        }}
      >
        <Pressable
          onPress={onClose}
          style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0 }}
        />
        <View
          style={{
            backgroundColor: bg,
            borderRadius: 18,
            borderWidth: 1,
            borderColor: border,
            padding: 16,
            maxHeight: cardMaxHeight,
          }}
        >
          <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 4 }}>
            <View style={{ flex: 1, paddingRight: 8 }}>
              <Text
                style={{
                  color: text,
                  fontSize: 20,
                  fontWeight: "700",
                  fontFamily: fonts.oswaldBold,
                  letterSpacing: 0.2,
                }}
              >
                {isPlayers ? "Edit player requirement" : "Edit opponent requirement"}
              </Text>
              {isOpponent && parsed.data?.teamName ? (
                <Text style={{ color: muted, fontSize: 12, marginTop: 2, fontFamily: fonts.medium }}>
                  {parsed.data.teamName}
                </Text>
              ) : null}
            </View>
            <TouchableOpacity onPress={onClose} hitSlop={8} disabled={saving}>
              <Ionicons name="close" size={22} color={muted} />
            </TouchableOpacity>
          </View>

          <ScrollView ref={scrollRef} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
            {isPlayers ? (
              <>
                <Text style={labelStyle}>PLAYERS NEEDED</Text>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 14 }}>
                  <TouchableOpacity
                    onPress={() => setPlayersNeeded((n) => Math.max(1, n - 1))}
                    style={{
                      width: 38,
                      height: 38,
                      borderRadius: 10,
                      backgroundColor: inputBg,
                      borderWidth: 1,
                      borderColor: border,
                      alignItems: "center",
                      justifyContent: "center",
                    }}
                  >
                    <Ionicons name="remove" size={18} color={text} />
                  </TouchableOpacity>
                  <Text
                    style={{
                      minWidth: 32,
                      textAlign: "center",
                      color: text,
                      fontSize: 18,
                      fontWeight: "700",
                      fontFamily: fonts.bold,
                    }}
                  >
                    {playersNeeded}
                  </Text>
                  <TouchableOpacity
                    onPress={() => setPlayersNeeded((n) => Math.min(50, n + 1))}
                    style={{
                      width: 38,
                      height: 38,
                      borderRadius: 10,
                      backgroundColor: inputBg,
                      borderWidth: 1,
                      borderColor: border,
                      alignItems: "center",
                      justifyContent: "center",
                    }}
                  >
                    <Ionicons name="add" size={18} color={text} />
                  </TouchableOpacity>
                </View>
              </>
            ) : null}

            <Text style={labelStyle}>SPORT</Text>
            {isOpponent ? (
              <SportChipPicker
                value={sport}
                onChange={setSport}
                textColor={text}
                borderColor={border}
                inputBg={inputBg}
                activeBg={accentColor}
                activeText="#FFFFFF"
              />
            ) : (
              <View onLayout={onFieldLayout("sport")}>
                <TextInput
                  value={sport}
                  onChangeText={(v) => setSport(v.slice(0, 40))}
                  onFocus={onFieldFocus("sport")}
                  placeholder="e.g. Cricket, Football, Badminton"
                  placeholderTextColor={placeholder}
                  style={inputStyle}
                />
              </View>
            )}

            <View onLayout={onFieldLayout("venue")}>
              <Text style={labelStyle}>{isPlayers ? "VENUE / TEAM" : "VENUE OR AREA (OPTIONAL)"}</Text>
              <TextInput
                value={venue}
                onChangeText={(v) => setVenue(v.slice(0, 120))}
                onFocus={onFieldFocus("venue")}
                placeholder="Ground, court or area"
                placeholderTextColor={placeholder}
                style={inputStyle}
              />
            </View>

            <View onLayout={onFieldLayout("when")}>
              <Text style={labelStyle}>WHEN (OPTIONAL)</Text>
              <TextInput
                value={when}
                onChangeText={(v) => setWhen(v.slice(0, 60))}
                onFocus={onFieldFocus("when")}
                placeholder="e.g. Sat, 28 Dec · 6:00 PM"
                placeholderTextColor={placeholder}
                style={inputStyle}
              />
            </View>

            {isPlayers ? (
              <View onLayout={onFieldLayout("location")}>
                <Text style={labelStyle}>LOCATION (OPTIONAL)</Text>
                <TextInput
                  value={location}
                  onChangeText={(v) => setLocation(v.slice(0, 120))}
                  onFocus={onFieldFocus("location")}
                  placeholder="Area, City"
                  placeholderTextColor={placeholder}
                  style={inputStyle}
                />
              </View>
            ) : null}

            {isOpponent ? (
              <>
                <Text style={labelStyle}>LEVEL</Text>
                <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
                  {LEVELS.map((lv) => {
                    const active = level.toLowerCase() === lv.toLowerCase();
                    return (
                      <TouchableOpacity
                        key={lv}
                        onPress={() => setLevel(active ? "" : lv)}
                        style={{
                          paddingHorizontal: 12,
                          paddingVertical: 8,
                          borderRadius: 999,
                          backgroundColor: active ? accentColor : inputBg,
                          borderWidth: 1,
                          borderColor: active ? accentColor : border,
                        }}
                      >
                        <Text
                          style={{
                            color: active ? "#FFFFFF" : text,
                            fontSize: 13,
                            fontWeight: "700",
                            fontFamily: fonts.semiBold,
                          }}
                        >
                          {lv}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </>
            ) : null}

            <View onLayout={onFieldLayout("note")}>
              <Text style={labelStyle}>NOTE</Text>
              <TextInput
                value={note}
                onChangeText={(v) => setNote(v.slice(0, 500))}
                onFocus={onFieldFocus("note")}
                multiline
                placeholder="Add details for players or teams..."
                placeholderTextColor={placeholder}
                style={[
                  inputStyle,
                  {
                    minHeight: 84,
                    maxHeight: 140,
                    textAlignVertical: "top",
                  },
                ]}
              />
            </View>
          </ScrollView>

          <View style={{ flexDirection: "row", justifyContent: "flex-end", gap: 10, marginTop: 16 }}>
            <TouchableOpacity
              onPress={onClose}
              disabled={saving}
              style={{
                paddingHorizontal: 16,
                paddingVertical: 10,
                borderRadius: 10,
                backgroundColor: inputBg,
                borderWidth: 1,
                borderColor: border,
              }}
            >
              <Text style={{ color: text, fontWeight: "700", fontSize: 14 }}>Cancel</Text>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={handleSave}
              disabled={saving}
              style={{
                paddingHorizontal: 18,
                paddingVertical: 10,
                borderRadius: 10,
                backgroundColor: accentColor,
                minWidth: 84,
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              {saving ? (
                <ActivityIndicator size="small" color="#FFFFFF" />
              ) : (
                <Text style={{ color: "#FFFFFF", fontWeight: "700", fontSize: 14 }}>Save</Text>
              )}
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>
  );
}
