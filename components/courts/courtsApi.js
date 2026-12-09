import Constants from "expo-constants";
import { API_URL, COURTS_BOOKING_API_URL } from "@/config/api";

const REQUEST_TIMEOUT_MS = 25000;

/** VYBE catalog — venues, details, slots (read-only). Kept separate from PlayFlash gateway. */
export function getCourtsCatalogBaseUrl() {
  return (
    process.env.EXPO_PUBLIC_COURTS_API_URL ||
    process.env.EXPO_PUBLIC_VYBE_PLAY_API_URL ||
    Constants.expoConfig?.extra?.courtsApiUrl ||
    ""
  )
    .replace(/\s+/g, "")
    .replace(/\/$/, "");
}

/** PlayFlash courts booking via gateway (or explicit booking URL override). */
export function getCourtsBookingBaseUrl() {
  return (
    process.env.EXPO_PUBLIC_COURTS_BOOKING_API_URL ||
    Constants.expoConfig?.extra?.courtsBookingApiUrl ||
    COURTS_BOOKING_API_URL ||
    API_URL ||
    ""
  )
    .replace(/\s+/g, "")
    .replace(/\/$/, "");
}

/** @deprecated use getCourtsCatalogBaseUrl / getCourtsBookingBaseUrl */
export function getCourtsApiBaseUrl() {
  return getCourtsCatalogBaseUrl() || getCourtsBookingBaseUrl();
}

function ensureCatalogBase() {
  const base = getCourtsCatalogBaseUrl();
  if (!base) {
    const error = new Error(
      "Courts catalog URL is not set. Add EXPO_PUBLIC_COURTS_API_URL to app/.env",
    );
    error.code = "COURTS_API_URL_MISSING";
    throw error;
  }
  return base;
}

function ensureBookingBase() {
  const base = getCourtsBookingBaseUrl();
  if (!base) {
    const error = new Error(
      "Courts booking URL is not set. Add EXPO_PUBLIC_API_URL (gateway) or EXPO_PUBLIC_COURTS_BOOKING_API_URL to app/.env",
    );
    error.code = "COURTS_BOOKING_API_URL_MISSING";
    throw error;
  }
  return base;
}

async function parseJson(response) {
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const message =
      data?.error?.message || data?.message || `Request failed (${response.status})`;
    const error = new Error(message);
    error.status = response.status;
    error.code = data?.error?.code || "REQUEST_FAILED";
    error.details = data?.error?.details;
    throw error;
  }
  return data;
}

async function courtsFetchOnce(
  base,
  path,
  { method = "GET", body, token, timeoutMs = REQUEST_TIMEOUT_MS } = {},
) {
  const url = `${base}${path.startsWith("/") ? path : `/${path}`}`;
  const headers = { Accept: "application/json" };
  if (token) headers.Authorization = `Bearer ${token}`;
  let requestBody;
  if (body !== undefined) {
    headers["Content-Type"] = "application/json";
    requestBody = JSON.stringify(body);
  }

  const request = fetch(url, { method, headers, body: requestBody }).then(parseJson);
  const timeout = new Promise((_, reject) => {
    setTimeout(() => {
      reject(new Error(`Request timed out after ${timeoutMs / 1000}s. API: ${base}`));
    }, timeoutMs);
  });
  return Promise.race([request, timeout]);
}

export async function courtsFetch(path, options = {}) {
  const base = options.booking ? ensureBookingBase() : ensureCatalogBase();
  return courtsFetchOnce(base, path, options);
}

export function partnerMediaUrl(path) {
  if (typeof path !== "string" || !path) return "";
  if (/^https?:\/\//i.test(path)) return path;
  const base = getCourtsCatalogBaseUrl();
  if (!base) return path;
  return `${base}${path.startsWith("/") ? path : `/${path}`}`;
}

export function playImageUrl(path, size = "detail") {
  const url = partnerMediaUrl(path);
  if (!url || size === "detail" || (size !== "thumb" && size !== "card")) return url;
  if (!/-detail\.webp(?:\?.*)?$/i.test(url)) return url;
  return url.replace(/-detail\.webp/i, `-${size}.webp`);
}

export function fetchLiveVenues() {
  return courtsFetch("/api/partner/venues");
}

export function fetchPublicVenue(id) {
  return courtsFetch(`/api/partner/venues/${encodeURIComponent(id)}`);
}

export function fetchVenueSlots(id, date) {
  return courtsFetch(`/api/partner/venues/${encodeURIComponent(id)}/slots?date=${date}`);
}

export function holdPlaySlot(token, id, body) {
  return courtsFetch(`/api/partner/venues/${encodeURIComponent(id)}/holds`, {
    method: "POST",
    token,
    body,
    booking: true,
  });
}

export function payPlayHold(token, holdId, couponCode) {
  return courtsFetch(`/api/partner/holds/${encodeURIComponent(holdId)}/pay`, {
    method: "POST",
    token,
    body: couponCode ? { couponCode } : {},
    booking: true,
  });
}

export function confirmPlayHold(token, holdId, body) {
  return courtsFetch(`/api/partner/holds/${encodeURIComponent(holdId)}/confirm`, {
    method: "POST",
    token,
    body,
    booking: true,
  });
}

export function cancelPlayHold(token, holdId) {
  return courtsFetch(`/api/partner/holds/${encodeURIComponent(holdId)}/cancel`, {
    method: "POST",
    token,
    body: { reason: "cancelled" },
    booking: true,
  });
}

export function fetchRescheduleSlots(token, id, date) {
  return courtsFetch(
    `/api/partner/bookings/${encodeURIComponent(id)}/reschedule-slots?date=${encodeURIComponent(date)}`,
    { token, booking: true },
  );
}

export function reschedulePlayBooking(token, id, body) {
  return courtsFetch(`/api/partner/bookings/${encodeURIComponent(id)}/reschedule`, {
    method: "POST",
    token,
    body,
    booking: true,
  });
}

export function completePlayReschedule(token, id, body) {
  return courtsFetch(`/api/partner/bookings/${encodeURIComponent(id)}/reschedule/complete`, {
    method: "POST",
    token,
    body,
    booking: true,
  });
}

export function cancelPlayReschedule(token, id) {
  return courtsFetch(`/api/partner/bookings/${encodeURIComponent(id)}/reschedule/cancel`, {
    method: "POST",
    token,
    body: {},
    booking: true,
  });
}

export function cancelPlayBooking(token, id, body = {}) {
  return courtsFetch(`/api/partner/bookings/${encodeURIComponent(id)}/cancel`, {
    method: "POST",
    token,
    body,
    booking: true,
  });
}

export function fetchMyPlayBookings(token) {
  return courtsFetch("/api/partner/bookings/mine", { token, booking: true });
}

export function playTicketPassUrl(ticketUrl) {
  const match = String(ticketUrl || "").match(/\/t\/([A-Za-z0-9_-]{20,})/);
  if (!match) return "";
  const base = getCourtsBookingBaseUrl() || getCourtsCatalogBaseUrl();
  if (!base) return "";
  return `${base}/api/partner/tickets/${encodeURIComponent(match[1])}/pass.png`;
}

const PLAY_ERRORS = {
  SLOT_TAKEN: "That slot was just booked.",
  PAYMENT_CANCELLED: "Payment was cancelled. The slot has been released.",
  INSUFFICIENT_FUNDS: "The bank declined this payment. You can try again.",
  NETWORK_TIMEOUT: "The payment timed out. You can try again.",
  GATEWAY_ERROR: "The payment gateway had a problem. You can try again.",
  UPI_PENDING: "That UPI payment is still pending. We'll keep the slot until it expires.",
  DUPLICATE_PAYMENT: "This payment was already recorded.",
  HOLD_EXPIRED: "That hold expired. Pick the slot again.",
  PAYMENT_ATTEMPTS: "This hold has been tried 3 times. Pick the slot again.",
  USER_CANCELLED: "Payment was cancelled. The slot has been released.",
  COURTS_API_URL_MISSING: "Set EXPO_PUBLIC_COURTS_API_URL in app/.env to your courts catalog API URL.",
  COURTS_BOOKING_API_URL_MISSING:
    "Set EXPO_PUBLIC_COURTS_BOOKING_API_URL in app/.env to your PlayFlash courts-service URL.",
  RAZORPAY_NOT_CONFIGURED: "Razorpay is not configured on courts-service yet.",
};

export function playBookingMessage(error) {
  return PLAY_ERRORS[error?.code] || error?.message || "Could not book that slot.";
}

export function markPaymentFailed(token, payload) {
  return courtsFetch("/api/payments/fail", {
    method: "POST",
    token,
    body: payload,
    booking: true,
  });
}

export async function fetchMyCoupons(token) {
  const data = await courtsFetch("/api/coupons/me", { token, booking: true });
  return {
    active: data?.active || [],
    redeemed: data?.redeemed || [],
    expired: data?.expired || [],
  };
}

export async function quoteCoupon(token, { code, vertical, basePaise, ownCouponApplied }) {
  return courtsFetch("/api/coupons/quote", {
    method: "POST",
    token,
    body: { code, vertical, basePaise, ownCouponApplied },
    booking: true,
  });
}

export function couponCancelNote(quote) {
  switch (quote?.couponOutcome) {
    case "restored":
      return "Your coupon will be available again after this refund.";
    case "replaced":
      return "We'll issue a replacement coupon after this refund.";
    case "kept":
      return "The coupon used on this booking stays redeemed.";
    default:
      return "";
  }
}
