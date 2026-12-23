import { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Image,
  KeyboardAvoidingView,
  Modal,
  Platform,
  ScrollView,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { FONT } from "@/app/team/teamTypography";
import DateTimeField from "./DateTimeField";
import { LIME, NAVY, teamLogoSource } from "./opponentUi";

const MAX_MESSAGE = 280;

function TeamBadge({ team }) {
  return (
    <View style={{ flex: 1, alignItems: "center" }}>
      <View style={{ width: 48, height: 48, borderRadius: 24, backgroundColor: "#000", alignItems: "center", justifyContent: "center", overflow: "hidden" }}>
        <Image source={teamLogoSource(team)} style={{ width: 40, height: 40 }} resizeMode="contain" />
      </View>
      <Text numberOfLines={1} style={{ color: "#fff", fontFamily: FONT.bodyBold, marginTop: 6, fontSize: 13 }}>
        {team?.teamName}
      </Text>
      {team?.location ? (
        <Text numberOfLines={1} style={{ color: "#9CA3AF", fontSize: 11, fontFamily: FONT.body }}>
          {team.location}
        </Text>
      ) : null}
    </View>
  );
}

/**
 * Compose a challenge: optional message, proposed time and venue. Warns when accepting it would
 * replace the team's current opponent.
 */
export default function ChallengeSheet({ visible, team, target, currentOpponent, sending, onClose, onSend, isDark, T }) {
  const insets = useSafeAreaInsets();
  const [message, setMessage] = useState("");
  const [proposedAt, setProposedAt] = useState(null);
  const [venue, setVenue] = useState("");

  useEffect(() => {
    if (!visible) return;
    setMessage("");
    setProposedAt(null);
    const hc = team?.homeCourt;
    setVenue(hc?.venueName ? [hc.venueName, hc.courtName].filter(Boolean).join(" · ") : "");
  }, [visible, team]);

  if (!target) return null;
  const surface = isDark ? T.surface : "#FFFEF8";
  const text = isDark ? T.text : "#111827";
  const dim = isDark ? T.textDim : "#6B7280";
  const inputStyle = {
    borderWidth: 1,
    borderColor: isDark ? T.border : "#E5E7EB",
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    backgroundColor: isDark ? T.inputBg : "#F9FAFB",
    color: text,
    fontFamily: FONT.body,
  };
  const replaces = currentOpponent && String(currentOpponent._id) !== String(target._id);

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1, justifyContent: "flex-end" }}>
        <TouchableOpacity activeOpacity={1} onPress={onClose} style={{ flex: 1, backgroundColor: isDark ? T.overlay : "rgba(0,0,0,0.45)" }} />
        <View style={{ backgroundColor: surface, borderTopLeftRadius: 24, borderTopRightRadius: 24, maxHeight: "88%" }}>
          <ScrollView contentContainerStyle={{ padding: 20, paddingBottom: Math.max(insets.bottom + 16, 24) }} keyboardShouldPersistTaps="handled">
            <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 16 }}>
              <Text style={{ fontFamily: FONT.heading, fontSize: 20, color: text }}>Send challenge</Text>
              <TouchableOpacity onPress={onClose} hitSlop={8} accessibilityLabel="Close">
                <Ionicons name="close" size={24} color={dim} />
              </TouchableOpacity>
            </View>

            {/* Matchup */}
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                justifyContent: "space-between",
                backgroundColor: NAVY,
                borderRadius: 16,
                padding: 14,
                marginBottom: 14,
              }}
            >
              <TeamBadge team={team} />
              <Text style={{ color: LIME, fontFamily: FONT.heading, fontSize: 18, marginHorizontal: 8 }}>VS</Text>
              <TeamBadge team={target} />
            </View>

            <Text style={{ fontFamily: FONT.body, fontSize: 13, color: dim, marginBottom: 14 }}>
              {target.teamName}'s owner gets a notification and can accept or decline. You'll be notified of their answer.
            </Text>

            {replaces ? (
              <View style={{ flexDirection: "row", gap: 8, backgroundColor: isDark ? "rgba(245,158,11,0.15)" : "#FEF3C7", borderRadius: 12, padding: 10, marginBottom: 14 }}>
                <Ionicons name="warning-outline" size={16} color="#B45309" />
                <Text style={{ flex: 1, fontFamily: FONT.body, fontSize: 12, color: isDark ? "#FBBF24" : "#92400E" }}>
                  If they accept, {target.teamName} replaces {currentOpponent.teamName} as your current opponent.
                </Text>
              </View>
            ) : null}

            <Text style={{ fontFamily: FONT.headingSemi, fontSize: 12, color: isDark ? T.textMuted : "#6B7280", marginBottom: 6 }}>MESSAGE (OPTIONAL)</Text>
            <TextInput
              value={message}
              onChangeText={(v) => setMessage(v.slice(0, MAX_MESSAGE))}
              placeholder={`Hey ${target.teamName}, up for a friendly match?`}
              placeholderTextColor={isDark ? T.textMuted : "#9CA3AF"}
              multiline
              style={[inputStyle, { minHeight: 76, textAlignVertical: "top" }]}
            />
            <Text style={{ alignSelf: "flex-end", fontSize: 11, color: isDark ? T.textMuted : "#9CA3AF", marginTop: 4, marginBottom: 10 }}>
              {message.length}/{MAX_MESSAGE}
            </Text>

            <DateTimeField value={proposedAt} onChange={setProposedAt} isDark={isDark} T={T} />

            <Text style={{ fontFamily: FONT.headingSemi, fontSize: 12, color: isDark ? T.textMuted : "#6B7280", marginBottom: 6 }}>VENUE (OPTIONAL)</Text>
            <TextInput
              value={venue}
              onChangeText={(v) => setVenue(v.slice(0, 160))}
              placeholder="Ground, court or area"
              placeholderTextColor={isDark ? T.textMuted : "#9CA3AF"}
              style={[inputStyle, { marginBottom: 18 }]}
            />

            <TouchableOpacity
              onPress={() => onSend({ message: message.trim(), proposedAt: proposedAt ? proposedAt.toISOString() : null, venue: venue.trim() })}
              disabled={sending}
              accessibilityRole="button"
              style={{ backgroundColor: LIME, borderRadius: 14, paddingVertical: 14, alignItems: "center", flexDirection: "row", justifyContent: "center", gap: 8, opacity: sending ? 0.7 : 1 }}
            >
              {sending ? <ActivityIndicator color={NAVY} /> : <Ionicons name="flash" size={16} color={NAVY} />}
              <Text style={{ fontFamily: FONT.bodyBold, color: NAVY, fontSize: 15 }}>{sending ? "Sending…" : "Send challenge"}</Text>
            </TouchableOpacity>
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}
