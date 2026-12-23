import { getOpponentRequestsAPI } from "@/services/TeamApi";
import { getCommunityPostAPI, updateCommunityPostAPI } from "@/services/CommunityPostApi";
import { loadMyTeams } from "@/hooks/useChallengeTeam";
import { OPPONENT_POST_STATUS, setOpponentWantedPostStatus } from "@/lib/courtGamePostFormat";

const MAX_TEAMS_CHECKED = 10;

/**
 * Pending challenges the viewer's teams have sent, as Map(toTeamId -> fromTeamName), so feed cards
 * show "Challenge sent" after a refresh instead of re-enabling the button.
 */
export async function loadSentChallengeMap() {
  const sent = new Map();
  let teams = [];
  try {
    teams = await loadMyTeams();
  } catch {
    return sent;
  }
  const results = await Promise.allSettled(
    teams.slice(0, MAX_TEAMS_CHECKED).map((t) =>
      getOpponentRequestsAPI({ teamId: String(t._id), box: "outgoing", status: "pending", limit: 50 }).then((res) => ({ team: t, items: res?.data || [] })),
    ),
  );
  for (const r of results) {
    if (r.status !== "fulfilled") continue;
    for (const req of r.value.items) {
      const toId = String(req?.team?._id || "");
      if (toId && !sent.has(toId)) sent.set(toId, r.value.team.teamName);
    }
  }
  return sent;
}

/** Pending challenges that came in through a specific opponent post. */
export async function countPostChallenges(teamId, postId) {
  if (!teamId || !postId) return 0;
  const res = await getOpponentRequestsAPI({ teamId: String(teamId), box: "incoming", status: "pending", limit: 50 });
  return (res?.data || []).filter((r) => String(r.postId || "") === String(postId)).length;
}

/** Marks an opponent post as matched; returns the new content. Only the post author can edit it. */
export async function markOpponentPostMatched(postOrId) {
  let post = typeof postOrId === "object" && postOrId?.content ? postOrId : null;
  if (!post) {
    const res = await getCommunityPostAPI(String(postOrId));
    post = res?.data || res?.post || res;
  }
  if (!post?._id) throw new Error("Post not found");
  const content = setOpponentWantedPostStatus(post.content, OPPONENT_POST_STATUS.MATCHED);
  await updateCommunityPostAPI(String(post._id), { content });
  return content;
}
