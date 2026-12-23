import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Alert } from "react-native";
import { useRouter } from "expo-router";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { getTeamsAPI, sendOpponentRequestAPI } from "@/services/TeamApi";
import { sportsMatch } from "@/lib/sportMatch";
import { showToast } from "@/context/ToastContext";
import { apiErrorMessage } from "@/components/opponents/opponentUi";

const LAST_FROM_KEY = "opp_challenge_from_v1";
const TEAMS_TTL_MS = 60 * 1000;

// Shared by every feed card so scrolling the feed doesn't refetch the viewer's teams per card.
let teamsCache = { at: 0, teams: null, inflight: null };

export const loadMyTeams = async (force = false) => {
  if (!force && teamsCache.teams && Date.now() - teamsCache.at < TEAMS_TTL_MS) return teamsCache.teams;
  if (teamsCache.inflight) return teamsCache.inflight;
  teamsCache.inflight = getTeamsAPI({ limit: 50 })
    .then((res) => {
      const teams = res?.data || res?.teams || [];
      teamsCache = { at: Date.now(), teams, inflight: null };
      return teams;
    })
    .catch((err) => {
      teamsCache.inflight = null;
      throw err;
    });
  return teamsCache.inflight;
};

/**
 * Challenge flow for a target team: which of the viewer's teams can challenge it, which one is
 * selected ("Challenge as"), and sending the request. Used by the feed card and the team preview.
 * target: { teamId, teamName, sport }
 */
export default function useChallengeTeam({ target, postId = null, source = "post", initialSentFrom = null }) {
  const router = useRouter();
  const [myTeams, setMyTeams] = useState(null);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [selectedId, setSelectedId] = useState(null);
  const [sending, setSending] = useState(false);
  const [sentFrom, setSentFrom] = useState(initialSentFrom);
  const loadedRef = useRef(false);

  useEffect(() => {
    if (initialSentFrom && !sentFrom) setSentFrom(initialSentFrom);
  }, [initialSentFrom, sentFrom]);

  const targetId = String(target?.teamId || "");
  const targetSport = target?.sport || "";

  const isOwnTarget = useMemo(
    () => Boolean(myTeams?.some((t) => String(t._id) === targetId)),
    [myTeams, targetId],
  );
  const eligible = useMemo(
    () => (myTeams || []).filter((t) => String(t._id) !== targetId && (!targetSport || sportsMatch(t.sport, targetSport))),
    [myTeams, targetId, targetSport],
  );
  const selected = eligible.find((t) => String(t._id) === String(selectedId)) || eligible[0] || null;

  const load = useCallback(
    async (force = false) => {
      if (loadedRef.current && !force) return;
      setLoading(true);
      setLoadError(false);
      try {
        const [teams, lastFrom] = await Promise.all([loadMyTeams(force), AsyncStorage.getItem(LAST_FROM_KEY).catch(() => null)]);
        loadedRef.current = true;
        setMyTeams(teams);
        if (lastFrom && teams.some((t) => String(t._id) === lastFrom)) setSelectedId(lastFrom);
      } catch {
        setLoadError(true);
      } finally {
        setLoading(false);
      }
    },
    [],
  );

  const send = useCallback(
    async (fromTeam = selected) => {
      if (!fromTeam || sending || sentFrom || !targetId) return null;
      setSending(true);
      try {
        const res = await sendOpponentRequestAPI({
          fromTeamId: fromTeam._id,
          toTeamId: targetId,
          message: postId ? "Responding to your post" : "",
          source,
          postId,
        });
        AsyncStorage.setItem(LAST_FROM_KEY, String(fromTeam._id)).catch(() => {});
        const name = target?.teamName || "the team";
        if (res?.status === "linked") {
          setSentFrom(fromTeam.teamName);
          showToast(`${name} is now ${fromTeam.teamName}'s opponent`, "success");
        } else if (res?.status === "incoming_exists") {
          Alert.alert("They already challenged you", `${name} sent ${fromTeam.teamName} a challenge. Review it now?`, [
            { text: "Later", style: "cancel" },
            {
              text: "Review",
              onPress: () =>
                router.push({
                  pathname: "/team/[teamId]",
                  params: { teamId: String(fromTeam._id), initialTab: "OPPONENTS", section: "requests", box: "incoming" },
                }),
            },
          ]);
        } else {
          setSentFrom(fromTeam.teamName);
          showToast(res?.duplicate ? "You already challenged this team" : `Challenge sent to ${name}`, "success");
        }
        return res;
      } catch (err) {
        Alert.alert("Couldn't send challenge", apiErrorMessage(err));
        return null;
      } finally {
        setSending(false);
      }
    },
    [selected, sending, sentFrom, targetId, postId, source, target?.teamName, router],
  );

  return {
    myTeams,
    eligible,
    selected,
    setSelectedId,
    isOwnTarget,
    loading,
    loadError,
    load,
    send,
    sending,
    sentFrom,
  };
}
