import AsyncStorage from "@react-native-async-storage/async-storage";
import { checkTeamOwnerAPI, getTeamByIdAPI } from "@/services/TeamApi";
import { getPlayersByTeamAPI } from "@/services/PlayerApi";
import { createCommunityPostAPI } from "@/services/CommunityPostApi";
import { extractPlayersFromApiResponse } from "@/lib/playerRoster";
import { buildCourtGamePostContent } from "@/lib/courtGamePostFormat";
import { readCourtBookingPostState, updateCourtBookingPostVisibility } from "@/lib/courtBookingPostStore";
import { emitAIRefresh } from "@/lib/aiEvents";

/**
 * Flash AI actions that touch team data kept on this device. Each mirrors the matching control
 * on the team screens (Team tab → Retire, Home tab → Private/Public and Post Requirement) and
 * returns a short user-facing result. Voice tool calls reach the app before the server answers,
 * so each action re-checks that the user can manage the team.
 */
const retiredKey = (teamId) => `team_retired_v1:${teamId}`;
const privacyKey = (teamId) => `team_privacy_v1:${teamId}`;

const canManageTeam = async (teamId) => {
  const res = await checkTeamOwnerAPI(teamId).catch(() => null);
  return res?.isOwner === true || res?.isTeamOwner === true || res?.isManager === true;
};

const loadTeam = async (teamId) => {
  const res = await getTeamByIdAPI(teamId).catch(() => null);
  return res?.data || res?.team || null;
};

export async function retireTeamPlayer({ teamId, playerId, name, note, retiredBy }) {
  if (!teamId || !playerId) return { ok: false, message: "I couldn't tell which player to retire." };
  if (!(await canManageTeam(teamId))) return { ok: false, message: "Only the team owner or a manager can retire players." };

  let list = [];
  try {
    const parsed = JSON.parse((await AsyncStorage.getItem(retiredKey(teamId))) || "[]");
    if (Array.isArray(parsed)) list = parsed;
  } catch {}
  const pid = String(playerId);
  let playerName = String(name || "").trim();
  if (!playerName) {
    // Voice tool calls carry only the player id.
    const players = extractPlayersFromApiResponse(await getPlayersByTeamAPI(teamId).catch(() => null));
    const p = players.find((x) => String(x?._id || x?.id || "") === pid);
    playerName = [p?.firstName, p?.lastName].filter(Boolean).join(" ").trim() || p?.name || "";
  }
  const entry = {
    id: pid,
    name: playerName || "Player",
    note: String(note || "").trim(),
    retiredAt: new Date().toISOString(),
    retiredBy: retiredBy || "",
  };
  await AsyncStorage.setItem(retiredKey(teamId), JSON.stringify([entry, ...list.filter((r) => String(r.id) !== pid)]));
  emitAIRefresh(["roster", "teams"]);
  return { ok: true, message: `${entry.name} moved to Retired.` };
}

export async function setTeamVisibility({ teamId, visibility }) {
  if (!teamId) return { ok: false, message: "I couldn't tell which team to update." };
  if (!(await canManageTeam(teamId))) return { ok: false, message: "Only the team owner or a manager can change team visibility." };
  const isPrivate = visibility === "private";
  const team = await loadTeam(teamId);
  const bookingId = String(team?.homeCourt?.bookingId || "");
  if (bookingId) {
    const state = await readCourtBookingPostState(bookingId).catch(() => null);
    if (state?.postId) await updateCourtBookingPostVisibility(bookingId, { isPrivate });
  }
  await AsyncStorage.setItem(privacyKey(teamId), isPrivate ? "private" : "public");
  emitAIRefresh(["teams"]);
  return { ok: true, message: isPrivate ? "Team set to Private." : "Team set to Public." };
}

/** True unless the team was explicitly made public (the Home tab defaults to Private). */
const isTeamPrivate = async (teamId, team) => {
  const bookingId = String(team?.homeCourt?.bookingId || "");
  if (bookingId) {
    const state = await readCourtBookingPostState(bookingId).catch(() => null);
    if (state?.postId) return !!state.isPrivate;
  }
  const saved = await AsyncStorage.getItem(privacyKey(teamId)).catch(() => null);
  return saved !== "public";
};

/** Posts from the in-chat requirement form. `makePublic` switches a Private team to Public first (the user tapped that). */
export async function postTeamRequirement({ teamId, playersNeeded, note, makePublic = false }) {
  const needed = parseInt(playersNeeded, 10);
  if (!teamId) return { ok: false, message: "I couldn't tell which team to post for." };
  if (!Number.isFinite(needed) || needed < 1) return { ok: false, message: "Enter how many players you need (at least 1)." };
  if (!(await canManageTeam(teamId))) return { ok: false, message: "Only the team owner or a manager can post a requirement." };

  const team = await loadTeam(teamId);
  if (!team) return { ok: false, message: "I couldn't load that team. Please try again." };
  if (await isTeamPrivate(teamId, team)) {
    if (!makePublic) {
      return { ok: false, code: "PRIVATE", message: "Your team is Private, so the post would be hidden. Make it Public to post." };
    }
    const vis = await setTeamVisibility({ teamId, visibility: "public" });
    if (!vis.ok) return vis;
  }

  const players = extractPlayersFromApiResponse(await getPlayersByTeamAPI(teamId).catch(() => null));
  const hc = team.homeCourt;
  const sport = team.sport || hc?.sport || "";
  const content = buildCourtGamePostContent({
    sport: sport || "Team Game",
    venueName: hc?.venueName || team.teamName || "Team",
    courtName: hc?.courtName || "",
    playersGoing: Math.max(1, players.length),
    playersNeeded: needed,
    area: hc?.area || team.location || "",
    city: hc?.city || "",
    description: String(note || "").trim() || `Join ${team.teamName || "our team"} on PlayFlash!`,
    bookingRef: String(hc?.bookingId || ""),
  });
  await createCommunityPostAPI({ content, sport, teamId });
  emitAIRefresh(["teams"]);
  return { ok: true, message: `Posted "Looking for ${needed} ${needed === 1 ? "player" : "players"}" to the Posts feed.` };
}
