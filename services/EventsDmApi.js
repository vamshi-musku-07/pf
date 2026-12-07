import createApiService from "@/lib/apiService";
import { DM_API_URL } from "@/config/api";

const dmApi = createApiService(DM_API_URL);

export const listDmConversationsAPI = () =>
  dmApi.get("/conversations").then((r) => r.data);

export const listArchivedDmConversationsAPI = () =>
  dmApi.get("/conversations/archived").then((r) => r.data);

export const getOrCreateDmConversationAPI = (payload) =>
  dmApi.post("/conversations", payload).then((r) => r.data);

export const getDmMessagesAPI = (conversationId, params = {}) =>
  dmApi
    .get(`/conversations/${conversationId}/messages`, { params })
    .then((r) => r.data);

export const sendDmMessageAPI = (conversationId, body, senderName) =>
  dmApi
    .post(`/conversations/${conversationId}/messages`, { body, senderName })
    .then((r) => r.data);

export const markDmReadAPI = (conversationId) =>
  dmApi.post(`/conversations/${conversationId}/read`).then((r) => r.data);

export const archiveDmConversationAPI = (conversationId) =>
  dmApi.post(`/conversations/${conversationId}/archive`).then((r) => r.data);

export const unarchiveDmConversationAPI = (conversationId) =>
  dmApi.post(`/conversations/${conversationId}/unarchive`).then((r) => r.data);
