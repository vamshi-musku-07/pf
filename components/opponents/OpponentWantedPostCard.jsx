import { useEffect, useState } from "react";
import { ActivityIndicator, Alert, Image, Text, TouchableOpacity, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import useChallengeTeam from "@/hooks/useChallengeTeam";
import { copyTeamCode } from "@/lib/teamCode";
import { OPPONENT_POST_STATUS } from "@/lib/courtGamePostFormat";
import { showToast } from "@/context/ToastContext";
import { getTeamByIdAPI } from "@/services/TeamApi";
import TeamPreviewSheet from "./TeamPreviewSheet";
import { DEFAULT_TEAM_LOGO, LIME, NAVY, apiErrorMessage, sportDisplayName, sportIconSource, teamLogoSource } from "./opponentUi";

// Cache fetched team logos by teamId so scrolling the feed doesn't re-fetch per card.
const teamLogoCache = new Map();

/**
 * Feed card for an "Opponent wanted" post. Challenge and View team both open the team preview,
 * where the viewer picks which of their teams sends the request (source "post").
 */
export default function OpponentWantedPostCard({ post, wanted, postTeam, isOwn, colors, sentFrom: initialSentFrom = null, onMarkMatched }) {
  const { TEXT, MUTED, BORDER, INPUT_BG, POST_BG } = colors;
  const [preview, setPreview] = useState(null); // null | { focusChallenge }
  const [marking, setMarking] = useState(false);
  const [fetchedLogo, setFetchedLogo] = useState(() => teamLogoCache.get(String(postTeam.teamId || "")) ?? null);
  const [logoFailed, setLogoFailed] = useState(false);
  const matched = wanted.status === OPPONENT_POST_STATUS.MATCHED;
  const sport = wanted.sport || postTeam.sport || "";
  const sportIcon = sportIconSource(sport);
  const teamCode = wanted.teamCode || postTeam.teamCode || "";
  const resolvedLogo = postTeam.teamlogo || fetchedLogo || "";

  useEffect(() => {
    const tid = String(postTeam.teamId || "");
    if (!tid || postTeam.teamlogo || teamLogoCache.has(tid)) return undefined;
    let alive = true;
    getTeamByIdAPI(tid)
      .then((res) => {
        const logo = (res?.data || res?.team || res)?.teamlogo || "";
        teamLogoCache.set(tid, logo);
        if (alive) setFetchedLogo(logo);
      })
      .catch(() => {
        teamLogoCache.set(tid, "");
      });
    return () => {
      alive = false;
    };
  }, [postTeam.teamId, postTeam.teamlogo]);

  const challenge = useChallengeTeam({
    target: { teamId: postTeam.teamId, teamName: postTeam.teamName, sport },
    postId: post?._id ? String(post._id) : null,
    initialSentFrom,
  });

  const confirmMatched = () => {
    if (!onMarkMatched || marking) return;
    Alert.alert("Mark as matched?", "Your post stays in the feed with a Matched badge and other teams can't challenge from it anymore.", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Mark matched",
        onPress: async () => {
          setMarking(true);
          try {
            await onMarkMatched(post);
            showToast("Post marked as matched", "success");
          } catch (err) {
            Alert.alert("Couldn't update the post", apiErrorMessage(err));
          } finally {
            setMarking(false);
          }
        },
      },
    ]);
  };

  const rows = [
    wanted.when ? { icon: "calendar-outline", text: wanted.when } : null,
    wanted.venue ? { icon: "location-outline", text: wanted.venue } : null,
    wanted.level ? { icon: "speedometer-outline", text: `${wanted.level} level` } : null,
  ].filter(Boolean);

  const sent = challenge.sentFrom;

  return (
    <View style={{ paddingHorizontal: 16, marginTop: 14 }}>
      <View style={{ borderRadius: 14, borderWidth: 1, borderColor: BORDER, backgroundColor: INPUT_BG, padding: 14, gap: 10, opacity: matched ? 0.85 : 1 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
          <View style={{ width: 42, height: 42, borderRadius: 12, backgroundColor: NAVY, alignItems: "center", justifyContent: "center", overflow: "hidden", borderWidth: 1, borderColor: BORDER }}>
            <Image
              source={logoFailed ? DEFAULT_TEAM_LOGO : teamLogoSource({ teamlogo: resolvedLogo, sport })}
              style={{ width: 42, height: 42 }}
              resizeMode="cover"
              onError={() => setLogoFailed(true)}
            />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={{ color: TEXT, fontSize: 16, fontWeight: "800" }} numberOfLines={1}>
              {postTeam.teamName}
            </Text>
            <Text style={{ color: MUTED, fontSize: 12, fontWeight: "600" }} numberOfLines={1}>
              {matched ? "Found an opponent" : "Looking for an opponent"}
            </Text>
          </View>
          <View style={{ backgroundColor: matched ? POST_BG : LIME, borderWidth: matched ? 1 : 0, borderColor: BORDER, paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999 }}>
            <Text style={{ color: matched ? TEXT : NAVY, fontSize: 11, fontWeight: "800" }}>{matched ? "MATCHED" : "OPPONENT WANTED"}</Text>
          </View>
        </View>

        <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 999, backgroundColor: NAVY }}>
            {sportIcon ? <Image source={sportIcon} style={{ width: 16, height: 16 }} resizeMode="contain" /> : <Ionicons name="trophy-outline" size={14} color={LIME} />}
            <Text style={{ color: "#FFFFFF", fontSize: 13, fontWeight: "800" }}>{sport ? sportDisplayName(sport) : "Any sport"}</Text>
          </View>
          {teamCode ? (
            <TouchableOpacity
              onPress={() => copyTeamCode({ teamCode, teamName: postTeam.teamName, sport })}
              accessibilityLabel={`Copy team code ${teamCode}`}
              style={{ flexDirection: "row", alignItems: "center", gap: 5, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 999, borderWidth: 1, borderColor: BORDER, backgroundColor: POST_BG }}
            >
              <Ionicons name="pricetag-outline" size={13} color={MUTED} />
              <Text style={{ color: TEXT, fontSize: 12, fontWeight: "800", letterSpacing: 0.6 }}>{teamCode}</Text>
              <Ionicons name="copy-outline" size={12} color={MUTED} />
            </TouchableOpacity>
          ) : null}
        </View>

        {rows.map((r) => (
          <View key={r.icon} style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <Ionicons name={r.icon} size={16} color={MUTED} />
            <Text style={{ color: TEXT, fontSize: 14, fontWeight: "600", flex: 1 }}>{r.text}</Text>
          </View>
        ))}

        {wanted.note ? (
          <View style={{ borderTopWidth: 1, borderTopColor: BORDER, paddingTop: 10 }}>
            <Text style={{ color: TEXT, fontSize: 14, lineHeight: 20 }}>{wanted.note}</Text>
          </View>
        ) : null}

        {isOwn ? (
          <View style={{ flexDirection: "row", gap: 10, marginTop: 4 }}>
            <TouchableOpacity
              onPress={() => setPreview({ focusChallenge: false })}
              activeOpacity={0.85}
              style={{ flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, paddingVertical: 11, borderRadius: 11, borderWidth: 1, borderColor: BORDER, backgroundColor: POST_BG }}
            >
              <Ionicons name="shield-outline" size={16} color={TEXT} />
              <Text style={{ color: TEXT, fontSize: 13, fontWeight: "700" }}>View team</Text>
            </TouchableOpacity>
            {!matched && onMarkMatched ? (
              <TouchableOpacity
                onPress={confirmMatched}
                disabled={marking}
                activeOpacity={0.85}
                style={{ flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, paddingVertical: 11, borderRadius: 11, backgroundColor: LIME }}
              >
                {marking ? <ActivityIndicator size="small" color={NAVY} /> : <Ionicons name="checkmark-done" size={16} color={NAVY} />}
                <Text style={{ color: NAVY, fontSize: 13, fontWeight: "800" }}>Mark matched</Text>
              </TouchableOpacity>
            ) : null}
          </View>
        ) : (
          <View style={{ flexDirection: "row", gap: 10, marginTop: 4 }}>
            <TouchableOpacity
              onPress={() => setPreview({ focusChallenge: false })}
              activeOpacity={0.85}
              style={{ flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, paddingVertical: 11, borderRadius: 11, borderWidth: 1, borderColor: BORDER, backgroundColor: POST_BG }}
            >
              <Ionicons name="shield-outline" size={16} color={TEXT} />
              <Text style={{ color: TEXT, fontSize: 13, fontWeight: "700" }}>View team</Text>
            </TouchableOpacity>
            {!matched ? (
              <TouchableOpacity
                disabled={Boolean(sent)}
                onPress={() => setPreview({ focusChallenge: true })}
                activeOpacity={0.85}
                accessibilityRole="button"
                accessibilityLabel={`Challenge ${postTeam.teamName}`}
                style={{
                  flex: 1,
                  flexDirection: "row",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: 6,
                  paddingVertical: 11,
                  borderRadius: 11,
                  backgroundColor: sent ? "rgba(154,234,98,0.2)" : LIME,
                }}
              >
                <Ionicons name={sent ? "checkmark-circle" : "flash"} size={15} color={sent ? "#3F6212" : NAVY} />
                <Text style={{ color: sent ? "#3F6212" : NAVY, fontSize: 13, fontWeight: "800" }} numberOfLines={1}>
                  {sent ? "Challenge sent" : "Challenge"}
                </Text>
              </TouchableOpacity>
            ) : null}
          </View>
        )}
        {!isOwn && sent ? (
          <Text style={{ color: MUTED, fontSize: 12, fontWeight: "600" }} numberOfLines={1}>
            Sent from {sent}. You'll be notified when they respond.
          </Text>
        ) : null}
      </View>

      <TeamPreviewSheet
        visible={Boolean(preview)}
        onClose={() => setPreview(null)}
        target={{ teamId: postTeam.teamId, teamName: postTeam.teamName, sport, teamCode, teamlogo: resolvedLogo }}
        challenge={isOwn || matched ? null : challenge}
        mode={preview?.focusChallenge ? "challenge" : "members"}
        colors={colors}
      />
    </View>
  );
}
