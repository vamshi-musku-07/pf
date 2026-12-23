import { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, Alert, RefreshControl, ScrollView, Text, TouchableOpacity, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { Image as ExpoImage } from "expo-image";
import { useFocusEffect } from "expo-router";
import { FONT } from "@/app/team/teamTypography";
import { TEAM_EMPTY_ICONS, TEAM_EMPTY_ICON_STYLE } from "@/constants/teamEmptyIcons";
import { cancelOpponentRequestAPI, getOpponentRequestCountAPI, getOpponentRequestsAPI, respondOpponentRequestAPI } from "@/services/TeamApi";
import { markOpponentPostMatched } from "@/lib/opponentPosts";
import { showToast } from "@/context/ToastContext";
import OpponentRequestCard from "./OpponentRequestCard";
import { LIME, NAVY, apiErrorMessage } from "./opponentUi";

const PAGE = 20;

/**
 * Received / Sent challenges for a team. Actions are optimistic: the card leaves the list at once
 * and comes back with an explanation if the server refuses.
 */
export default function OpponentRequestsSection({
  teamId,
  currentOpponent,
  initialBox = "incoming",
  hasLiveGame,
  onLiveGameBlocked,
  onAccepted,
  onChanged,
  onPostRequirement,
  isDark,
  T,
}) {
  const [box, setBox] = useState(initialBox === "outgoing" ? "outgoing" : "incoming");
  const [showHistory, setShowHistory] = useState(false);
  const [items, setItems] = useState([]);
  const [page, setPage] = useState(1);
  const [hasNext, setHasNext] = useState(false);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [busy, setBusy] = useState({});
  const [error, setError] = useState(null);
  const [counts, setCounts] = useState({ incoming: 0, outgoing: 0 });
  const autoSwitchedRef = useRef(false);

  useEffect(() => {
    if (initialBox === "incoming" || initialBox === "outgoing") setBox(initialBox);
  }, [initialBox]);

  const loadCounts = useCallback(async () => {
    try {
      const res = await getOpponentRequestCountAPI(teamId);
      const next = { incoming: Number(res?.incoming) || 0, outgoing: Number(res?.outgoing) || 0 };
      setCounts(next);
      // If there are no received requests yet but the user has sent ones, show Sent right away.
      if (!autoSwitchedRef.current && initialBox !== "outgoing" && next.incoming === 0 && next.outgoing > 0) {
        autoSwitchedRef.current = true;
        setBox("outgoing");
      }
    } catch {
      // non-fatal
    }
  }, [teamId, initialBox]);

  const load = useCallback(
    async (pageNum = 1, append = false) => {
      try {
        const res = await getOpponentRequestsAPI({ teamId, box, status: showHistory ? "all" : "pending", page: pageNum, limit: PAGE });
        const list = Array.isArray(res?.data) ? res.data : [];
        setItems((prev) => (append ? [...prev, ...list] : list));
        setHasNext(Boolean(res?.pagination?.hasNextPage));
        setPage(pageNum);
        setError(null);
      } catch (err) {
        if (!append) setError(apiErrorMessage(err, "Couldn't load challenges."));
      }
    },
    [teamId, box, showHistory],
  );

  useEffect(() => {
    setLoading(true);
    Promise.all([load(1), loadCounts()]).finally(() => setLoading(false));
  }, [load, loadCounts]);

  // Refetch when returning to this tab (e.g. after challenging a team from the Posts feed).
  useFocusEffect(
    useCallback(() => {
      load(1);
      loadCounts();
    }, [load, loadCounts]),
  );

  const refresh = async () => {
    setRefreshing(true);
    await Promise.all([load(1), loadCounts()]);
    setRefreshing(false);
  };

  const loadMore = async () => {
    if (loadingMore || !hasNext) return;
    setLoadingMore(true);
    await load(page + 1, true);
    setLoadingMore(false);
  };

  /** Optimistically removes the card; restores it in place on failure. */
  const act = async (req, kind, call) => {
    const index = items.findIndex((r) => r._id === req._id);
    setBusy((b) => ({ ...b, [req._id]: kind }));
    try {
      const res = await call();
      setItems((prev) => prev.filter((r) => r._id !== req._id));
      loadCounts();
      onChanged?.();
      return res;
    } catch (err) {
      Alert.alert("Couldn't update challenge", apiErrorMessage(err));
      setItems((prev) => (prev.some((r) => r._id === req._id) ? prev : [...prev.slice(0, index), req, ...prev.slice(index)]));
      load(1);
      return null;
    } finally {
      setBusy((b) => {
        const next = { ...b };
        delete next[req._id];
        return next;
      });
    }
  };

  const promptMarkMatched = (postId) =>
    Alert.alert("Mark your opponent post as matched?", "Other teams will see you found an opponent and can't challenge from the post anymore.", [
      { text: "Keep it open", style: "cancel" },
      {
        text: "Mark matched",
        onPress: () =>
          markOpponentPostMatched(postId)
            .then(() => showToast("Post marked as matched", "success"))
            .catch((err) => Alert.alert("Couldn't update the post", apiErrorMessage(err, "Only the person who posted it can change it."))),
      },
    ]);

  const accept = (req) => {
    if (hasLiveGame) {
      onLiveGameBlocked?.();
      return;
    }
    const doAccept = async () => {
      const res = await act(req, "accept", () => respondOpponentRequestAPI(req._id, "accept"));
      if (!res) return;
      onAccepted?.(req.team);
      if (req.source === "post" && req.postId) promptMarkMatched(req.postId);
    };
    if (currentOpponent && String(currentOpponent._id) !== String(req.team?._id)) {
      Alert.alert(
        "Replace current opponent?",
        `${req.team?.teamName || "This team"} will replace ${currentOpponent.teamName} as your opponent. Other open challenges will be closed.`,
        [{ text: "Not now", style: "cancel" }, { text: "Accept", onPress: doAccept }],
      );
    } else {
      doAccept();
    }
  };

  const decline = (req) =>
    Alert.alert("Decline challenge?", `${req.team?.teamName || "The team"} will be told you can't play this time.`, [
      { text: "Keep", style: "cancel" },
      { text: "Decline", style: "destructive", onPress: () => act(req, "decline", () => respondOpponentRequestAPI(req._id, "decline")) },
    ]);

  const cancel = (req) =>
    Alert.alert("Cancel challenge?", `Withdraw your challenge to ${req.team?.teamName || "this team"}?`, [
      { text: "Keep", style: "cancel" },
      { text: "Withdraw", style: "destructive", onPress: () => act(req, "cancel", () => cancelOpponentRequestAPI(req._id)) },
    ]);

  const segBg = isDark ? T.surfaceAlt : "#ECEEE8";
  const muted = isDark ? T.textMuted : "#9CA3AF";

  return (
    <ScrollView
      style={{ flex: 1 }}
      contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 40 }}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} colors={[isDark ? T.refresh : NAVY]} tintColor={isDark ? T.refresh : NAVY} />}
    >
      {/* Received / Sent */}
      <View style={{ flexDirection: "row", backgroundColor: segBg, borderRadius: 12, padding: 3, marginBottom: 12 }}>
        {[
          { id: "incoming", label: "Received", count: counts.incoming },
          { id: "outgoing", label: "Sent", count: counts.outgoing },
        ].map((s) => {
          const active = box === s.id;
          return (
            <TouchableOpacity
              key={s.id}
              onPress={() => {
                autoSwitchedRef.current = true;
                setBox(s.id);
              }}
              accessibilityRole="tab"
              accessibilityState={{ selected: active }}
              style={{ flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, paddingVertical: 8, borderRadius: 10, backgroundColor: active ? (isDark ? T.surface : "#FFFFFF") : "transparent" }}
            >
              <Text style={{ fontFamily: active ? FONT.bodyBold : FONT.bodySemi, color: active ? (isDark ? T.text : NAVY) : muted, fontSize: 13 }}>
                {s.label}
              </Text>
              {s.count > 0 ? (
                <View style={{ minWidth: 18, height: 18, borderRadius: 9, paddingHorizontal: 5, backgroundColor: active ? (isDark ? LIME : NAVY) : muted, alignItems: "center", justifyContent: "center" }}>
                  <Text style={{ fontFamily: FONT.bodyBold, fontSize: 10, color: active ? (isDark ? NAVY : "#FFFFFF") : "#FFFFFF" }}>
                    {s.count > 9 ? "9+" : s.count}
                  </Text>
                </View>
              ) : null}
            </TouchableOpacity>
          );
        })}
      </View>

      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 10 }}>
        <TouchableOpacity onPress={() => setShowHistory((v) => !v)} style={{ flexDirection: "row", alignItems: "center", gap: 6 }} accessibilityRole="switch" accessibilityState={{ checked: showHistory }}>
          <Ionicons name={showHistory ? "checkbox" : "square-outline"} size={16} color={isDark ? T.textDim : "#6B7280"} />
          <Text style={{ fontFamily: FONT.body, fontSize: 12, color: isDark ? T.textDim : "#6B7280" }}>Show past challenges</Text>
        </TouchableOpacity>
        {onPostRequirement ? (
          <TouchableOpacity onPress={onPostRequirement} style={{ flexDirection: "row", alignItems: "center", gap: 4 }} accessibilityRole="button">
            <Ionicons name="megaphone-outline" size={14} color={isDark ? LIME : NAVY} />
            <Text style={{ fontFamily: FONT.bodyBold, fontSize: 12, color: isDark ? LIME : NAVY }}>Post opponent requirement</Text>
          </TouchableOpacity>
        ) : null}
      </View>

      {loading ? (
        <ActivityIndicator style={{ marginTop: 30 }} color={isDark ? T.refresh : NAVY} />
      ) : error ? (
        <View style={{ alignItems: "center", paddingVertical: 30 }}>
          <Text style={{ fontFamily: FONT.body, color: muted, marginBottom: 10 }}>{error}</Text>
          <TouchableOpacity onPress={refresh}>
            <Text style={{ fontFamily: FONT.bodyBold, color: isDark ? LIME : NAVY }}>Try again</Text>
          </TouchableOpacity>
        </View>
      ) : items.length === 0 ? (
        <View style={{ alignItems: "center", paddingVertical: 28 }}>
          <ExpoImage source={TEAM_EMPTY_ICONS.opponent} style={TEAM_EMPTY_ICON_STYLE} contentFit="contain" />
          <Text style={{ fontFamily: FONT.bodySemi, color: isDark ? T.text : "#374151", marginTop: 4 }}>
            {box === "incoming" ? "No challenges yet" : "You haven't challenged anyone"}
          </Text>
          <Text style={{ fontFamily: FONT.body, fontSize: 12, color: muted, textAlign: "center", marginTop: 4, paddingHorizontal: 20 }}>
            {box === "incoming"
              ? "Post an opponent requirement so other teams can find and challenge you."
              : "Find a team in Find opponents and tap Challenge."}
          </Text>
          {box === "incoming" && onPostRequirement ? (
            <TouchableOpacity onPress={onPostRequirement} style={{ marginTop: 14, backgroundColor: LIME, borderRadius: 12, paddingHorizontal: 16, paddingVertical: 10 }}>
              <Text style={{ fontFamily: FONT.bodyBold, color: NAVY }}>Post opponent requirement</Text>
            </TouchableOpacity>
          ) : null}
        </View>
      ) : (
        items.map((req) => (
          <OpponentRequestCard
            key={req._id}
            request={req}
            busy={busy[req._id]}
            onAccept={() => accept(req)}
            onDecline={() => decline(req)}
            onCancel={() => cancel(req)}
            isDark={isDark}
            T={T}
          />
        ))
      )}

      {hasNext ? (
        <TouchableOpacity onPress={loadMore} style={{ alignItems: "center", paddingVertical: 12 }}>
          {loadingMore ? <ActivityIndicator color={isDark ? T.refresh : NAVY} /> : <Text style={{ fontFamily: FONT.bodyBold, color: isDark ? T.text : NAVY }}>Load more</Text>}
        </TouchableOpacity>
      ) : null}
    </ScrollView>
  );
}
