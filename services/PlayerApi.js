import createApiService from "@/lib/apiService";
import { PLAYER_API_URL } from "@/config/api";

const playerApi = createApiService(PLAYER_API_URL);

/** Fetch the authenticated user's push/inbox notifications. */
export const getNotificationInboxAPI = (limit = 50) =>
  playerApi.get("/notifications/inbox", { params: { limit } }).then((r) => r.data);
