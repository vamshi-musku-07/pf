import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Alert, Text, TouchableOpacity, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useFocusEffect } from "expo-router";
import { listCommunityPostsAPI } from "@/services/CommunityPostApi";
import {
  OPPONENT_POST_STATUS,
  getOpponentWantedTeam,
  isOpponentWantedPostExpired,
  parseOpponentWantedPostContent,
} from "@/lib/courtGamePostFormat";
import { countPostChallenges, markOpponentPostMatched } from "@/lib/opponentPosts";
import { showToast } from "@/context/ToastContext";
import { FONT } from "@/app/team/teamTypography";
import { LIME, NAVY, apiErrorMessage, sportDisplayName } from "./opponentUi";

/**
 * Shows the team's active "Opponent wanted" post inside Team Details so the owner/manager
 * can see waiting challenges, jump to Requests, or mark the post as matched without
 * hunting for it in the feed.
 */
export default function ActiveOpponentPostBanner({ teamId, isOwner, onViewRequests, isDark, T, refreshKey = 0 }) {
  const [active, setActive] = useState(null); // { post, wanted }
  const [challengeCount, setChallengeCount] = useState(null);
  const [marking, setMarking] = useState(false);

  const load = useCallback(async () => {
    if (!teamId || !isOwner) return;
    try {
      const res = await listCommunityPostsAPI({ limit: 40 });
      const list = Array.isArray(res?.data) ? res.data : Array.isArray(res?.posts) ? res.posts : [];
      const tid = String(teamId);
      const hit = list.find((p) => {
        const pt = getOpponentWantedTeam(p);
        if (!pt || String(pt.teamId) !== tid) return false;
        const parsed = parseOpponentWantedPostContent(p.content);
        if (!parsed || parsed.status === OPPONENT_POST_STATUS.MATCHED) return false;
        if (isOpponentWantedPostExpired(p)) return false;
        return true;
      });
      if (!hit) {
        setActive(null);
        setChallengeCount(null);
        return;
      }
      const wanted = parseOpponentWantedPostContent(hit.content);
      setActive({ post: hit, wanted });
      const n = await countPostChallenges(tid, hit._id).catch(() => 0);
      setChallengeCount(n);
    } catch {
      // non-fatal
    }
  }, [teamId, isOwner]);

  useEffect(() => {
    load();
  }, [load, refreshKey]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  if (!isOwner || !active) return null;

  const { post, wanted } = active;
  const surface = isDark ? T.surface : "#FFFFFF";
  const border = isDark ? T.border : "#E5E7EB";
  const text = isDark ? T.text : "#111827";
  const dim = isDark ? T.textDim : "#6B7280";

  const confirmMatched = () => {
    if (marking) return;
    Alert.alert(
      "Mark post as matched?",
      "Your opponent post stays in the feed with a Matched badge and other teams can't challenge from it anymore.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Mark matched",
          onPress: async () => {
            setMarking(true);
            try {
              await markOpponentPostMatched(post);
              setActive(null);
              showToast("Opponent post marked as matched", "success");
            } catch (err) {
              Alert.alert("Couldn't update the post", apiErrorMessage(err));
            } finally {
              setMarking(false);
            }
          },
        },
      ],
    );
  };

  const summary = [wanted.sport ? sportDisplayName(wanted.sport) : null, wanted.when || null, wanted.venue || null]
    .filter(Boolean)
    .join(" · ");

  return (
    <View
      style={{
        borderRadius: 16,
        padding: 14,
        marginBottom: 14,
        borderWidth: 1,
        borderColor: border,
        backgroundColor: surface,
        gap: 10,
      }}
    >
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8, flex: 1 }}>
          <View style={{ width: 28, height: 28, borderRadius: 8, backgroundColor: NAVY, alignItems: "center", justifyContent: "center" }}>
            <Ionicons name="megaphone" size={14} color={LIME} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={{ fontFamily: FONT.bodyBold, fontSize: 14, color: text }} numberOfLines={1}>
              Active opponent post
            </Text>
            {summary ? (
              <Text style={{ fontFamily: FONT.body, fontSize: 12, color: dim }} numberOfLines={1}>
                {summary}
              </Text>
            ) : null}
          </View>
        </View>
        <View style={{ backgroundColor: LIME, paddingHorizontal: 8, paddingVertical: 4, borderRadius: 999 }}>
          <Text style={{ fontFamily: FONT.bodyBold, fontSize: 10, color: NAVY }}>LIVE</Text>
        </View>
      </View>

      <View style={{ flexDirection: "row", gap: 8 }}>
        {onViewRequests ? (
          <TouchableOpacity
            onPress={onViewRequests}
            activeOpacity={0.85}
            style={{
              flex: 1,
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "center",
              gap: 6,
              paddingVertical: 10,
              borderRadius: 11,
              borderWidth: 1,
              borderColor: border,
              backgroundColor: isDark ? T.inputBg : "#F9FAFB",
            }}
          >
            <Ionicons name="mail-unread-outline" size={15} color={text} />
            <Text style={{ fontFamily: FONT.bodyBold, fontSize: 12, color: text }} numberOfLines={1}>
              {challengeCount == null ? "View requests" : `View requests (${challengeCount})`}
            </Text>
          </TouchableOpacity>
        ) : null}

        <TouchableOpacity
          onPress={confirmMatched}
          disabled={marking}
          activeOpacity={0.85}
          style={{
            flex: 1,
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "center",
            gap: 6,
            paddingVertical: 10,
            borderRadius: 11,
            backgroundColor: LIME,
          }}
        >
          {marking ? <ActivityIndicator size="small" color={NAVY} /> : <Ionicons name="checkmark-done" size={15} color={NAVY} />}
          <Text style={{ fontFamily: FONT.bodyBold, fontSize: 12, color: NAVY }}>Mark matched</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}
