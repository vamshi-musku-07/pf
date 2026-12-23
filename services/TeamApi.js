import createApiService from "@/lib/apiService";
import { TEAM_API_URL } from "@/config/api";
import { getAccessToken } from "@/lib/tokenStorage";

const teamApi = createApiService(TEAM_API_URL);

const parseFetchPayload = async (response) => {
  const raw = await response.text();
  if (!raw) return null;

  try {
    return JSON.parse(raw);
  } catch {
    return { message: raw };
  }
};

const sendMultipartTeamRequest = async ({ path, method, body, fallbackMessage }) => {
  const token = await getAccessToken();
  const response = await fetch(`${TEAM_API_URL}${path}`, {
    method,
    headers: token
      ? {
          Authorization: `Bearer ${token}`,
        }
      : undefined,
    body,
  });

  const payload = await parseFetchPayload(response);

  if (!response.ok) {
    const error = new Error(payload?.message || fallbackMessage);
    error.response = { data: payload };
    throw error;
  }

  return payload;
};

export const createTeamAPI = (teamData) => {
  if (teamData instanceof FormData) {
    return sendMultipartTeamRequest({
      path: "/createteam",
      method: "POST",
      body: teamData,
      fallbackMessage: "Failed to create team",
    });
  }

  return teamApi
    .post("/createteam", teamData)
    .then((response) => response.data);
};

export const getTeamsAPI = (params = {}) => {
  const qs = new URLSearchParams(params).toString();
  return teamApi.get(`/getteams${qs ? `?${qs}` : ""}`).then((response) => response.data);
};

export const getTeamByIdAPI = (teamId) => {
  return teamApi.get(`/getteam/${teamId}`).then((response) => response.data);
};

/** Public team summary by its shareable code ("PF-7K3Q9X"); 404 when no team has that code. */
export const getTeamByCodeAPI = (code) =>
  teamApi.get(`/team-by-code/${encodeURIComponent(String(code || "").trim())}`).then((response) => response.data);

export const updateTeamAPI = (teamId, updateData) => {
  if (updateData instanceof FormData) {
    return sendMultipartTeamRequest({
      path: `/updateteam/${teamId}`,
      method: "PUT",
      body: updateData,
      fallbackMessage: "Failed to update team",
    });
  }

  return teamApi
    .put(`/updateteam/${teamId}`, updateData)
    .then((response) => response.data);
};

export const deleteTeamAPI = (teamId) => {
  return teamApi
    .delete(`/deleteteam/${teamId}`)
    .then((response) => response.data);
};

export const checkTeamOwnerAPI = (teamId) => {
  return teamApi
    .get(`/check-owner/${teamId}`)
    .then((response) => response.data);
};

export const addOpponentsAPI = (teamId, opponentId) => {
  return teamApi
    .post("/add-opponents", { teamId, opponentId })
    .then((response) => response.data);
};

export const deleteOpponentAPI = (teamId, opponentId) => {
  return teamApi
    .delete(`/delete-opponent/${teamId}/${opponentId}`)
    .then((response) => response.data);
};

export const getOpponentsAPI = (params = {}) => {
  const qs = new URLSearchParams(params).toString();
  return teamApi
    .get(`/getopponents${qs ? `?${qs}` : ""}`)
    .then((response) => response.data);
};

/**
 * Opponent challenges. send -> { status: "pending" | "linked" | "incoming_exists", request }.
 * "linked" means you manage both teams so they were linked straight away.
 */
export const sendOpponentRequestAPI = ({ fromTeamId, toTeamId, message = "", proposedAt = null, venue = "", source = "direct", postId = null }) =>
  teamApi
    .post("/opponent-requests", { fromTeamId, toTeamId, message, proposedAt, venue, source, postId })
    .then((response) => response.data);

export const getOpponentRequestsAPI = ({ teamId, box = "incoming", status = "pending", page = 1, limit = 20 }) =>
  teamApi
    .get("/opponent-requests", { params: { teamId, box, status, page, limit } })
    .then((response) => response.data);

export const getOpponentRequestCountAPI = (teamId) =>
  teamApi
    .get("/opponent-requests/count", { params: { teamId } })
    .then((response) => response.data);

export const respondOpponentRequestAPI = (requestId, action, reason = "") =>
  teamApi
    .post(`/opponent-requests/${encodeURIComponent(requestId)}/${action === "accept" ? "accept" : "decline"}`, action === "accept" ? {} : { reason })
    .then((response) => response.data);

export const cancelOpponentRequestAPI = (requestId) =>
  teamApi
    .post(`/opponent-requests/${encodeURIComponent(requestId)}/cancel`, {})
    .then((response) => response.data);

export const getStoredOpponentAPI = (opponentId) => {
  return teamApi
    .get(`/opponent/${opponentId}`)
    .then((response) => response.data);
};
