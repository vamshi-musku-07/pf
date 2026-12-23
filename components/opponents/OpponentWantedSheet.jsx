import { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Dimensions,
  Modal,
  ScrollView,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { FONT } from "@/app/team/teamTypography";
import { createCommunityPostAPI } from "@/services/CommunityPostApi";
import { buildOpponentWantedPostContent } from "@/lib/courtGamePostFormat";
import { showToast } from "@/context/ToastContext";
import useKeyboardInset from "@/hooks/useKeyboardInset";
import { scrollSheetToField } from "@/components/KeyboardBottomSheet";
import { copyTeamCode } from "@/lib/teamCode";
import DateTimeField from "./DateTimeField";
import SportChipPicker from "./SportChipPicker";
import { LIME, NAVY, canonicalSport, sportDisplayName, whenLabel } from "./opponentUi";

const LEVELS = ["Casual", "Intermediate", "Competitive"];
const WINDOW_HEIGHT = Dimensions.get("window").height;

/**
 * "Opponent wanted" community post for a team. Other teams' owners see it in the Posts feed
 * with a Challenge button, which sends an opponent request back to this team.
 */
export default function OpponentWantedSheet({ visible, team, teamId, onClose, onPosted, isDark, T }) {
  const insets = useSafeAreaInsets();
  const keyboardHeight = useKeyboardInset();
  const scrollRef = useRef(null);
  const fieldY = useRef({});
  const [sport, setSport] = useState("");
  const [when, setWhen] = useState(null);
  const [venue, setVenue] = useState("");
  const [level, setLevel] = useState("");
  const [note, setNote] = useState("");
  const [posting, setPosting] = useState(false);

  useEffect(() => {
    if (!visible) return;
    setSport(team?.sport ? canonicalSport(team.sport) : "");
    setWhen(null);
    setLevel("");
    setNote("");
    const hc = team?.homeCourt;
    setVenue(
      hc?.venueName
        ? [hc.venueName, hc.courtName].filter(Boolean).join(" · ")
        : [hc?.area, hc?.city].filter(Boolean).join(", ") || team?.location || "",
    );
  }, [visible, team]);

  const id = String(teamId || team?._id || "");
  const teamName = team?.teamName || "Our team";
  const teamCode = team?.teamCode || "";
  const canPost = Boolean(sport) && !posting;

  const submit = async () => {
    if (!canPost || !id) return;
    setPosting(true);
    try {
      const content = buildOpponentWantedPostContent({
        sport,
        teamName,
        teamId: id,
        teamCode,
        when: when ? whenLabel(when.toISOString()) : "",
        whenAtMs: when ? when.getTime() : null,
        venue: venue.trim(),
        level,
        note: note.trim() || `${teamName} is looking for a ${sportDisplayName(sport)} match. Tap Challenge to send us a request!`,
      });
      await createCommunityPostAPI({
        content,
        taggedTeams: [{ teamId: id, teamName, teamlogo: team?.teamlogo || "" }],
      });
      showToast("Posted to the Posts feed!", "success");
      onPosted?.();
      onClose?.();
    } catch (err) {
      Alert.alert("Could not post", err?.message || "Please try again.");
    } finally {
      setPosting(false);
    }
  };

  const onFieldLayout = (key) => (e) => {
    fieldY.current[key] = e.nativeEvent.layout.y;
  };
  const onFieldFocus = (key) => () => scrollSheetToField(scrollRef, fieldY.current[key]);

  const surface = isDark ? T.surface : "#FFFEF8";
  const text = isDark ? T.text : "#111827";
  const dim = isDark ? T.textDim : "#6B7280";
  const border = isDark ? T.border : "#E5E7EB";
  const inputBg = isDark ? T.inputBg : "#F9FAFB";
  const labelStyle = { fontFamily: FONT.headingSemi, fontSize: 12, color: isDark ? T.textMuted : "#6B7280", marginBottom: 6 };
  const inputStyle = {
    borderWidth: 1,
    borderColor: border,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    backgroundColor: inputBg,
    color: text,
    fontFamily: FONT.body,
  };

  const bottomPad = keyboardHeight > 0 ? keyboardHeight + 12 : 0;
  const sheetMaxHeight = Math.max(260, Math.min(WINDOW_HEIGHT * 0.9, WINDOW_HEIGHT - insets.top - bottomPad - 16));

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      <View style={{ flex: 1, justifyContent: "flex-end", paddingBottom: bottomPad, backgroundColor: isDark ? T.overlay : "rgba(0,0,0,0.45)" }}>
        <TouchableOpacity activeOpacity={1} onPress={onClose} style={{ flex: 1 }} accessible={false} />
        <View style={{ backgroundColor: surface, borderTopLeftRadius: 24, borderTopRightRadius: 24, maxHeight: sheetMaxHeight, overflow: "hidden" }}>
          <ScrollView
            ref={scrollRef}
            contentContainerStyle={{ padding: 20, paddingBottom: keyboardHeight > 0 ? 20 : Math.max(insets.bottom + 16, 24) }}
            keyboardShouldPersistTaps="handled"
          >
            <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 8 }}>
              <Text style={{ fontFamily: FONT.heading, fontSize: 20, color: text }}>Find an opponent</Text>
              <TouchableOpacity onPress={onClose} hitSlop={8} accessibilityLabel="Close">
                <Ionicons name="close" size={24} color={dim} />
              </TouchableOpacity>
            </View>
            <Text style={{ fontFamily: FONT.body, fontSize: 13, color: dim, marginBottom: 16 }}>
              Post to the community feed. {sport ? `${sportDisplayName(sport)} teams` : "Other teams"} can challenge {teamName} straight from the post, and the challenges show up under Requests.
            </Text>

            <Text style={labelStyle}>SPORT</Text>
            <View style={{ marginBottom: 14 }}>
              <SportChipPicker value={sport} onChange={setSport} textColor={text} borderColor={border} inputBg={inputBg} activeBg={LIME} activeText={NAVY} />
              {!sport ? (
                <Text style={{ fontFamily: FONT.body, fontSize: 12, color: dim, marginTop: 6 }}>Pick the sport you want to play.</Text>
              ) : null}
            </View>

            {teamCode ? (
              <View style={{ flexDirection: "row", alignItems: "center", gap: 10, marginBottom: 14, padding: 12, borderRadius: 12, borderWidth: 1, borderColor: border, backgroundColor: inputBg }}>
                <Ionicons name="pricetag-outline" size={16} color={dim} />
                <View style={{ flex: 1 }}>
                  <Text style={{ fontFamily: FONT.body, fontSize: 11, color: dim }}>TEAM CODE · shown on the post</Text>
                  <Text style={{ fontFamily: FONT.bodyBold, fontSize: 15, color: text, letterSpacing: 1 }}>{teamCode}</Text>
                </View>
                <TouchableOpacity onPress={() => copyTeamCode(team)} hitSlop={8} accessibilityLabel="Copy team code">
                  <Ionicons name="copy-outline" size={18} color={text} />
                </TouchableOpacity>
              </View>
            ) : null}

            <DateTimeField value={when} onChange={setWhen} label="PREFERRED DATE & TIME (OPTIONAL)" isDark={isDark} T={T} />

            <View onLayout={onFieldLayout("venue")}>
              <Text style={labelStyle}>VENUE OR AREA (OPTIONAL)</Text>
              <TextInput
                value={venue}
                onChangeText={(v) => setVenue(v.slice(0, 120))}
                onFocus={onFieldFocus("venue")}
                placeholder="Ground, court or area"
                placeholderTextColor={isDark ? T.textMuted : "#9CA3AF"}
                style={[inputStyle, { marginBottom: 14 }]}
              />
            </View>

            <Text style={labelStyle}>LEVEL</Text>
            <View style={{ flexDirection: "row", gap: 8, marginBottom: 14 }}>
              {LEVELS.map((l) => {
                const active = level === l;
                return (
                  <TouchableOpacity
                    key={l}
                    onPress={() => setLevel(active ? "" : l)}
                    accessibilityRole="button"
                    accessibilityState={{ selected: active }}
                    style={{
                      paddingHorizontal: 12,
                      paddingVertical: 8,
                      borderRadius: 999,
                      borderWidth: 1,
                      borderColor: active ? LIME : border,
                      backgroundColor: active ? LIME : "transparent",
                    }}
                  >
                    <Text style={{ fontFamily: FONT.bodySemi, fontSize: 12, color: active ? NAVY : text }}>{l}</Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            <View onLayout={onFieldLayout("note")}>
              <Text style={labelStyle}>NOTE (OPTIONAL)</Text>
              <TextInput
                value={note}
                onChangeText={(v) => setNote(v.slice(0, 500))}
                onFocus={onFieldFocus("note")}
                placeholder="Format, overs, rules, anything opponents should know"
                placeholderTextColor={isDark ? T.textMuted : "#9CA3AF"}
                multiline
                style={[inputStyle, { minHeight: 76, textAlignVertical: "top", marginBottom: 18 }]}
              />
            </View>

            <TouchableOpacity
              onPress={submit}
              disabled={!canPost}
              accessibilityRole="button"
              style={{ backgroundColor: LIME, borderRadius: 14, paddingVertical: 14, alignItems: "center", flexDirection: "row", justifyContent: "center", gap: 8, opacity: canPost ? 1 : 0.5 }}
            >
              {posting ? <ActivityIndicator color={NAVY} /> : <Ionicons name="megaphone-outline" size={16} color={NAVY} />}
              <Text style={{ fontFamily: FONT.bodyBold, color: NAVY, fontSize: 15 }}>{posting ? "Posting…" : "Post to feed"}</Text>
            </TouchableOpacity>
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}
