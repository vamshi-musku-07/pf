import AsyncStorage from "@react-native-async-storage/async-storage";
import {
  courtGameStatusFor,
  getCourtGamePostStatus,
  parseCourtGamePostContent,
  setCourtGamePostGoing,
  setCourtGamePostRef,
  setCourtGamePostStatus,
} from "@/lib/courtGamePostFormat";
import {
  buildHostRetireReply,
  buildJoinDecisionReply,
  buildRetireReply,
  extractJoinRequests,
} from "@/lib/courtGameJoinRequests";
import {
  createCommunityCommentAPI,
  getCommunityPostAPI,
  listCommunityCommentsAPI,
  updateCommunityPostAPI,
} from "@/services/CommunityPostApi";

const keyFor = (bookingId) => `court_booking_post_v1:${bookingId}`;

/**
 * Public-post state for a court booking, stored on this device:
 * { postId, playersNeeded, description, postedAt, isPrivate, matchFull }.
 * The feed post itself is never deleted by the host toggles; it is hidden via
 * a "Status:" line and shown again when the host reopens it.
 */
export async function readCourtBookingPostState(bookingId) {
  if (!bookingId) return null;
  try {
    const raw = await AsyncStorage.getItem(keyFor(bookingId));
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? parsed : null;
  } catch {
    return null;
  }
}

export async function writeCourtBookingPostState(bookingId, state) {
  if (!bookingId) return;
  try {
    await AsyncStorage.setItem(keyFor(bookingId), JSON.stringify(state || {}));
  } catch {
    /* non-fatal */
  }
}

export async function clearCourtBookingPostState(bookingId) {
  if (!bookingId) return;
  try {
    await AsyncStorage.removeItem(keyFor(bookingId));
  } catch {
    /* non-fatal */
  }
}

/** True when an API error means the post no longer exists on the server. */
export function isPostGoneError(err) {
  const status = err?.response?.status ?? err?.status;
  if (status === 404 || status === 410) return true;
  const msg = String(err?.response?.data?.message || err?.message || "");
  return /not found|deleted|no longer/i.test(msg);
}

/**
 * Merges `patch` ({ isPrivate?, matchFull? }) into the booking's saved state and
 * updates the feed post's status to match. Throws on network errors so the caller
 * can keep the toggle unchanged. If the post was removed server-side, postId is cleared.
 */
export async function updateCourtBookingPostVisibility(bookingId, patch = {}) {
  const prev = (await readCourtBookingPostState(bookingId)) || {};
  const next = { ...prev, ...patch };
  let postGone = false;

  if (next.postId) {
    try {
      const res = await getCommunityPostAPI(next.postId);
      const post = res?.data || res;
      const content = String(post?.content || "");
      const wanted = courtGameStatusFor(next);
      if (content && getCourtGamePostStatus(content) !== wanted) {
        await updateCommunityPostAPI(next.postId, {
          content: setCourtGamePostStatus(content, wanted),
        });
      }
    } catch (err) {
      if (!isPostGoneError(err)) throw err;
      postGone = true;
      next.postId = "";
    }
  }

  await writeCourtBookingPostState(bookingId, next);
  return { state: next, postGone };
}

/** Adds the host booking id to older feed posts so joined players can open the same group chat. */
export async function ensureCourtGamePostRef(bookingId) {
  const state = (await readCourtBookingPostState(bookingId)) || {};
  if (!state.postId || state.refSynced) return;
  try {
    const res = await getCommunityPostAPI(state.postId);
    const content = String((res?.data || res)?.content || "");
    const game = parseCourtGamePostContent(content);
    if (game && game.bookingRef !== bookingId) {
      await updateCommunityPostAPI(state.postId, {
        content: setCourtGamePostRef(content, bookingId),
      });
    }
    await writeCourtBookingPostState(bookingId, { ...state, refSynced: true });
  } catch {
    /* retried on next visit */
  }
}

/**
 * Join requests on the booking's feed post, split into pending, accepted and
 * retired (accepted players who left, with their optional note). Accepted
 * players are cached in the booking state so the booking screen can list them
 * without a network call. A retirement frees its spot on the post once.
 */
export async function loadCourtGameJoinRequests(bookingId, hostId) {
  const state = (await readCourtBookingPostState(bookingId)) || {};
  if (!state.postId) return { postId: "", pending: [], accepted: [], retired: [] };

  let comments = [];
  try {
    const res = await listCommunityCommentsAPI(state.postId);
    comments = res?.data?.comments || res?.comments || [];
  } catch (err) {
    if (!isPostGoneError(err)) throw err;
    return {
      postId: "",
      pending: [],
      accepted: state.acceptedPlayers || [],
      retired: [],
    };
  }

  const all = extractJoinRequests(comments, {
    hostId,
    localDecisions: state.joinDecisions || {},
  });
  const retired = all.filter((r) => (r.retired || r.hostRetired) && r.decision === "accepted");
  const accepted = all.filter((r) => r.decision === "accepted" && !r.retired && !r.hostRetired);
  const pending = all.filter((r) => !r.decision && !r.retired && !r.hostRetired);

  const counted = new Set(state.countedRetiredIds || []);
  const newlyRetired = retired.filter((r) => !counted.has(r.id));
  if (newlyRetired.length) {
    try {
      const res = await getCommunityPostAPI(state.postId);
      const content = String((res?.data || res)?.content || "");
      const game = parseCourtGamePostContent(content);
      if (game) {
        const updated = setCourtGamePostGoing(content, game.playersGoing - newlyRetired.length);
        if (updated.content !== content) {
          await updateCommunityPostAPI(state.postId, { content: updated.content });
        }
      }
      newlyRetired.forEach((r) => counted.add(r.id));
    } catch {
      /* retried on next load */
    }
  }

  await writeCourtBookingPostState(bookingId, {
    ...state,
    countedRetiredIds: [...counted],
    acceptedPlayers: accepted.map(({ id, authorId, name, avatar, skill }) => ({
      id,
      authorId,
      name,
      avatar,
      skill,
    })),
  });
  return { postId: state.postId, pending, accepted, retired };
}

/**
 * Joined player leaves a game: replies on their own join request with an
 * optional note so the host sees it under Manage → Retired.
 */
export async function retireFromCourtGame(postId, myId, note, { myName = "", myAvatar = "" } = {}) {
  if (!postId || !myId) throw new Error("This game is no longer available.");
  const res = await listCommunityCommentsAPI(postId);
  const comments = res?.data?.comments || res?.comments || [];
  const mine = extractJoinRequests(comments, {}).find((r) => r.authorId === String(myId));
  if (!mine) throw new Error("We couldn't find your join request for this game.");
  if (mine.retired) return { alreadyRetired: true };
  await createCommunityCommentAPI(postId, {
    content: buildRetireReply(note),
    parentId: mine.id,
    authorName: myName,
    authorAvatar: myAvatar,
  });
  return { alreadyRetired: false };
}

/**
 * Host retires an accepted player from the game with an optional note.
 * Replies on the player's join request so the player sees it in Notifications
 * and frees the spot on the post.
 */
export async function hostRetireCourtGamePlayer(
  bookingId,
  request,
  note,
  { hostName = "", hostAvatar = "" } = {},
) {
  const state = (await readCourtBookingPostState(bookingId)) || {};
  if (!state.postId || !request?.id) {
    throw new Error("This game post is no longer available.");
  }

  await createCommunityCommentAPI(state.postId, {
    content: buildHostRetireReply(note),
    parentId: request.id,
    authorName: hostName,
    authorAvatar: hostAvatar,
  });

  const counted = new Set(state.countedRetiredIds || []);
  if (!counted.has(request.id)) {
    try {
      const res = await getCommunityPostAPI(state.postId);
      const content = String((res?.data || res)?.content || "");
      const game = parseCourtGamePostContent(content);
      if (game) {
        const updated = setCourtGamePostGoing(content, game.playersGoing - 1);
        if (updated.content !== content) {
          await updateCommunityPostAPI(state.postId, { content: updated.content });
        }
      }
      counted.add(request.id);
    } catch (err) {
      if (!isPostGoneError(err)) throw err;
    }
  }

  await writeCourtBookingPostState(bookingId, {
    ...state,
    countedRetiredIds: [...counted],
    acceptedPlayers: (state.acceptedPlayers || []).filter((p) => p.id !== request.id),
  });
}

/**
 * Accepts or declines a join request: replies on the request (so the player is
 * notified), records the decision, and on accept bumps the post's going count.
 * Returns { filled } when accepting made the game full.
 */
export async function decideCourtGameJoinRequest(
  bookingId,
  request,
  accepted,
  { hostName = "", hostAvatar = "" } = {},
) {
  const state = (await readCourtBookingPostState(bookingId)) || {};
  if (!state.postId) throw new Error("This game is no longer posted.");

  await createCommunityCommentAPI(state.postId, {
    content: buildJoinDecisionReply(request.name, accepted),
    parentId: request.id,
    authorName: hostName,
    authorAvatar: hostAvatar,
  });

  const next = {
    ...state,
    joinDecisions: {
      ...(state.joinDecisions || {}),
      [request.id]: accepted ? "accepted" : "declined",
    },
  };
  let filled = false;

  if (accepted) {
    const player = {
      id: request.id,
      authorId: request.authorId,
      name: request.name,
      avatar: request.avatar,
      skill: request.skill,
    };
    next.acceptedPlayers = [
      ...(state.acceptedPlayers || []).filter((p) => p.id !== request.id),
      player,
    ];
    next.countedRetiredIds = (state.countedRetiredIds || []).filter((id) => id !== request.id);
    try {
      const res = await getCommunityPostAPI(state.postId);
      const content = String((res?.data || res)?.content || "");
      const game = parseCourtGamePostContent(content);
      if (game) {
        const updated = setCourtGamePostGoing(content, game.playersGoing + 1);
        if (updated.content !== content) {
          await updateCommunityPostAPI(state.postId, { content: updated.content });
        }
        filled = updated.going >= updated.total;
      }
    } catch (err) {
      if (!isPostGoneError(err)) throw err;
    }
  }

  await writeCourtBookingPostState(bookingId, next);
  return { filled };
}
