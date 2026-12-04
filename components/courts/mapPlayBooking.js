import { playImageUrl } from "./courtsApi";
import {
  playMoment,
  playQrExpired,
  playShowOver,
  playSlotPhase,
} from "./playTicketTime";

const FALLBACK_IMAGE = require("../../assets/play/venue-rooftop-court.png");

function clock(min) {
  const hour = Math.floor(Number(min || 0) / 60);
  const minute = Number(min || 0) % 60;
  const suffix = hour >= 12 ? "PM" : "AM";
  const hour12 = hour % 12 || 12;
  return `${hour12}:${String(minute).padStart(2, "0")} ${suffix}`;
}

export function sortTickets(tickets, past) {
  return [...tickets].sort((a, b) => {
    const left = a.startsAt || 0;
    const right = b.startsAt || 0;
    if (!left && !right) return 0;
    if (!left) return 1;
    if (!right) return -1;
    return past ? right - left : left - right;
  });
}

export function mapPlayBooking(booking) {
  const cover = playImageUrl(booking.cover);
  const when = new Date(`${booking.date}T00:00:00`);
  const dateLabel = Number.isNaN(when.getTime())
    ? booking.date
    : when.toLocaleDateString("en-IN", { day: "numeric", month: "short" });
  const cancelled = ["cancelled", "expired", "failed"].includes(booking.status);
  const phase = playSlotPhase(booking);
  const over = !cancelled && phase === "completed";
  const status = cancelled
    ? booking.status === "failed"
      ? "Failed"
      : "Cancelled"
    : booking.status === "checked_in"
      ? "Checked in"
      : phase === "completed"
        ? "Completed"
        : phase === "active"
          ? "Active"
          : "Upcoming";

  return {
    id: `play-${booking.id || booking.publicId}`,
    kind: "play",
    title: booking.venueName || "Court",
    image: cover ? { uri: cover } : FALLBACK_IMAGE,
    qr: booking.ticket?.qr ? { uri: booking.ticket.qr } : null,
    muted: cancelled || over,
    expired: cancelled || playQrExpired(booking),
    startsAt: playMoment(booking, booking.startMin, { field: "start" }),
    fields: [
      { label: "DATE", value: dateLabel },
      { label: "TIME", value: clock(booking.startMin) },
      { label: "COURT", value: booking.courtName || "Court" },
      { label: "STATUS", value: status },
    ],
    playBooking: booking,
  };
}

/** Past = cancelled/failed or the slot itself is over — not merely “QR not open yet”. */
export function isPastPlayCard(card, now = Date.now()) {
  const booking = card?.playBooking;
  if (!booking) return true;
  if (["cancelled", "expired", "failed"].includes(booking.status)) return true;
  return playShowOver(booking, now);
}
