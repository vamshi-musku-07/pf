import { Ionicons } from "@expo/vector-icons";
import { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  BackHandler,
  Image,
  Linking,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  View } from "react-native";
import { saveTicketPng } from "./ticketDownload";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Text from "./PlayText";
import PlayRescheduleScreen from "./PlayRescheduleScreen";
import { useAuth } from "./useCourtsAuth";
import RewardScratchModal from "./RewardScratchModal";
import { couponCancelNote } from "./courtsApi";
import { cancelPlayBooking, playImageUrl, playTicketPassUrl } from "./courtsApi";
import { fonts } from "./fonts";
import {
  playCheckInTime,
  playMoment,
  playQrExpired,
  playSlotPhase,
  playShowOver,
  playTicketCourtRupees,
  playTicketPaidRupees } from "./playTicketTime";

/** PlayFlash ticket chrome — ink + lime accent. */
const ACCENT = "#9AEA62";
const INK = "#111827";
const ACCENT_SOFT = "#F3FCE8";
const BG = "#F3F4F6";
const NOTCH = 12;
const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];
const DAYS = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
];

function rupee(amount) {
  return `₹${Number(amount || 0).toFixed(2)}`;
}

function clock(minutes) {
  const value = Number(minutes) || 0;
  const h24 = Math.floor(value / 60);
  const mins = value % 60;
  const meridiem = h24 >= 12 ? "PM" : "AM";
  const h12 = h24 % 12 || 12;
  return `${h12}:${String(mins).padStart(2, "0")} ${meridiem}`;
}

function dateLabel(iso) {
  const [year, month, day] = String(iso || "").split("-").map(Number);
  if (!year || !month || !day) return iso || "";
  const date = new Date(year, month - 1, day);
  return `${day} ${MONTHS[date.getMonth()]}, ${DAYS[date.getDay()]}`;
}

function hoursLabel(startMin, endMin) {
  const hours = Math.max(
    1,
    Math.round((Number(endMin) - Number(startMin)) / 60)
  );
  return hours === 1 ? "1 Hour" : `${hours} Hours`;
}

function addressOf(booking) {
  return [booking.address, booking.area, booking.city, booking.state, booking.pincode]
    .filter(Boolean)
    .join(", ");
}

function rescheduleReason(booking, now = Date.now()) {
  if (booking.status === "checked_in") {
    return "This booking was already checked in, so it cannot be rescheduled.";
  }
  if (booking.status === "cancelled") {
    return "This booking is cancelled, so it cannot be rescheduled.";
  }
  if (booking.venueCancelReason === "weather") return "";
  if ((booking.rescheduleCount || 0) >= 1) {
    return "You can reschedule a booking only once.";
  }
  const start = playMoment(booking, booking.startMin, { field: "start" });
  if (!start || start - now < 2 * 60 * 60 * 1000) {
    return "You can reschedule only until 2 hours before the slot.";
  }
  return "";
}

function copyText(text) {
  try {
    const clipboardModule =
      require("react-native/Libraries/Components/Clipboard/Clipboard").default;
    clipboardModule.setString(String(text || ""));
    return true;
  } catch {
    return false;
  }
}

function statusMeta(booking, phase, passClosed) {
  if (booking.status === "cancelled" || passClosed) {
    return { label: "Cancelled", tone: "muted", icon: "close-circle" };
  }
  if (booking.status === "checked_in") {
    return { label: "Checked in", tone: "ok", icon: "checkmark-circle" };
  }
  if (phase === "completed") {
    return { label: "Completed", tone: "done", icon: "checkmark" };
  }
  if (phase === "active") {
    return { label: "Active", tone: "ok", icon: "play-circle" };
  }
  if (phase === "upcoming" || booking.status === "confirmed") {
    return { label: "Upcoming", tone: "ok", icon: "time-outline" };
  }
  return { label: String(booking.status || "Booked"), tone: "muted", icon: "ellipse" };
}

function sportIconName(sport) {
  const key = String(sport || "").toLowerCase();
  if (key.includes("basket")) return "basketball-outline";
  if (key.includes("tennis") || key.includes("badminton") || key.includes("pickle")) {
    return "tennisball-outline";
  }
  if (key.includes("cricket") || key.includes("baseball")) return "baseball-outline";
  if (key.includes("golf")) return "golf-outline";
  if (key.includes("swim")) return "water-outline";
  if (key.includes("gym") || key.includes("fitness")) return "barbell-outline";
  if (key.includes("yoga")) return "body-outline";
  if (key.includes("table") || key.includes("ping")) return "tennisball-outline";
  if (key.includes("foot") || key.includes("soccer") || key.includes("futsal")) {
    return "football-outline";
  }
  return "football-outline";
}

function QrCorners({ children }) {
  return (
    <View style={styles.qrBracketBox}>
      <View style={[styles.qrCorner, styles.qrTL]} />
      <View style={[styles.qrCorner, styles.qrTR]} />
      <View style={[styles.qrCorner, styles.qrBL]} />
      <View style={[styles.qrCorner, styles.qrBR]} />
      {children}
    </View>
  );
}

export default function PlayTicketScreen({
  bookings,
  onClose,
  justBooked = false }) {
  const insets = useSafeAreaInsets();
  const [index, setIndex] = useState(0);
  const [saving, setSaving] = useState(false);
  const [rows, setRows] = useState(bookings || []);
  const [rescheduleOpen, setRescheduleOpen] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [showConfirmed, setShowConfirmed] = useState(justBooked);
  const [rewardOpen, setRewardOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [qrLoaded, setQrLoaded] = useState(false);
  const { accessToken, ensureCourtsAuth } = useAuth();

  useEffect(() => {
    if (justBooked && bookings?.[0]?.id) setRewardOpen(true);
  }, [justBooked, bookings]);

  useEffect(() => {
    setRows(bookings || []);
  }, [bookings]);

  useEffect(() => {
    if (!justBooked) return undefined;
    const timer = setTimeout(() => setShowConfirmed(false), 4000);
    return () => clearTimeout(timer);
  }, [justBooked]);

  useEffect(() => {
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      onClose?.();
      return true;
    });
    return () => sub.remove();
  }, [onClose]);

  const booking = rows?.[index] || rows?.[0];

  useEffect(() => {
    setQrLoaded(false);
  }, [booking?.ticket?.qr, index]);

  if (!booking?.ticket) return null;

  const sport = booking.sport || "Play";
  const cover = playImageUrl(booking.cover, "detail");
  const facility = [
    booking.surface,
    booking.placement === "indoor"
      ? "Indoor"
      : booking.placement === "outdoor"
        ? "Outdoor"
        : "",
    sport,
  ]
    .filter(Boolean)
    .join(" · ");
  const address = addressOf(booking);
  const court = playTicketCourtRupees(booking);
  const paid = playTicketPaidRupees(booking);
  const phase = playSlotPhase(booking);
  const slotOver = playShowOver(booking);
  const qrExpired = playQrExpired(booking);
  const checkInTime = playCheckInTime(booking);
  const passClosed = ["cancelled", "expired", "failed"].includes(booking.status);
  const passNote = passClosed
    ? "This booking was cancelled"
    : qrExpired
      ? "This booking is over"
      : checkInTime === "too_early"
        ? "Check-in opens 30 minutes before your slot."
        : phase === "active"
          ? "Show this code at the venue"
          : slotOver
            ? "Show this code at the venue"
            : "Show this code at the venue when check-in opens";
  const status = statusMeta(booking, phase, passClosed);
  const qrUri = booking.ticket.qr || "";
  const qrPending = Boolean(qrUri) && !qrLoaded;

  const weatherClosed =
    booking.venueCancelReason === "weather" && booking.status === "confirmed";
  const quote = booking.cancellation;
  const refundLabel = !quote
    ? "Cancel booking"
    : quote.refundPaise > 0
      ? `Cancel · Refund ${rupee(quote.refundPaise / 100)}`
      : "Cancel · No refund";
  const blockReschedule = rescheduleReason(booking);

  const runCancel = async (reason) => {
    if (cancelling || !booking.id) return;
    const session = await ensureCourtsAuth();
    const token = session?.accessToken;
    if (!token) {
      Alert.alert("Sign in required", "Sign in to PlayFlash to cancel this booking.");
      return;
    }
    setCancelling(true);
    try {
      await cancelPlayBooking(token, booking.id, { reason });
      onClose?.();
    } catch (error) {
      Alert.alert(
        "Could not cancel",
        error?.message || "The booking is still confirmed."
      );
    } finally {
      setCancelling(false);
    }
  };

  const askCancel = (reason) => {
    const message =
      reason === "weather"
        ? "This refunds the full amount you paid, including the convenience fee."
        : quote?.summary || "The refund is calculated again on the server.";
    const note = couponCancelNote(quote);
    Alert.alert(
      reason === "weather" ? "Refund this booking?" : "Cancel this booking?",
      [message, note].filter(Boolean).join("\n\n"),
      [
        { text: "Keep booking", style: "cancel" },
        {
          text: reason === "weather" ? "Full refund" : "Cancel booking",
          style: "destructive",
          onPress: () => runCancel(reason) },
      ]
    );
  };

  const directions = () => {
    const destination =
      Number.isFinite(Number(booking.lat)) && Number.isFinite(Number(booking.lng))
        ? `${booking.lat},${booking.lng}`
        : address;
    if (!destination) return;
    Linking.openURL(
      `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(destination)}`
    ).catch(() => {});
  };

  const download = async () => {
    if (saving) return;
    setSaving(true);
    try {
      await saveTicketPng({
        url: playTicketPassUrl(booking.ticket?.url),
        filename: `PlayFlash-${booking.ticket?.code || "ticket"}` });
    } finally {
      setSaving(false);
    }
  };

  const share = () => {
    Share.share({
      message: `PlayFlash booking ${booking.ticket.code} at ${booking.venueName || "the venue"}` }).catch(() => {});
  };

  const onCopy = () => {
    if (!booking.ticket?.code) return;
    if (copyText(booking.ticket.code)) {
      setCopied(true);
      setTimeout(() => setCopied(false), 1400);
    }
  };

  const timeValue = `${clock(booking.startMin)} – ${clock(booking.endMin)} (${hoursLabel(booking.startMin, booking.endMin)})`;

  return (
    <View style={[styles.root, { paddingTop: insets.top }]}>
      <View style={styles.topBar}>
        <Pressable onPress={onClose} hitSlop={16} style={styles.sideSlot}>
          <Ionicons name="chevron-back" size={26} color="#111827" />
        </Pressable>
        <Text style={styles.brand}>PlayFlash</Text>
        <View style={styles.topActions}>
          <Pressable
            onPress={download}
            disabled={saving}
            hitSlop={10}
            style={styles.iconBtn}
          >
            <Ionicons
              name="download-outline"
              size={22}
              color={saving ? "#9CA3AF" : "#111827"}
            />
          </Pressable>
          <Pressable onPress={share} hitSlop={10} style={styles.iconBtn}>
            <Ionicons name="share-social-outline" size={22} color="#111827" />
          </Pressable>
        </View>
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{
          paddingBottom: insets.bottom + 28,
          paddingHorizontal: 16 }}
      >
        {showConfirmed ? (
          <View style={styles.confirmBanner}>
            <View style={styles.check}>
              <Ionicons name="checkmark" size={22} color={INK} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.confirmTitle}>Booking Confirmed</Text>
              <Text style={styles.confirmSub}>
                Your {sport.toLowerCase()} booking is confirmed.
                {rows.length > 1 ? ` ${index + 1} of ${rows.length}` : ""}
              </Text>
            </View>
          </View>
        ) : null}

        {/* Hero */}
        <View style={styles.hero}>
          {cover ? (
            <Image source={{ uri: cover }} style={styles.heroImage} />
          ) : (
            <View style={[styles.heroImage, styles.heroFallback]} />
          )}
          <View style={styles.heroScrim} />
          <View style={styles.heroTop}>
            <View style={styles.sportPill}>
              <Ionicons name={sportIconName(sport)} size={14} color="#FFFFFF" />
              <Text style={styles.sportPillText}>{sport.toUpperCase()}</Text>
            </View>
            <View
              style={[
                styles.statusPill,
                status.tone === "ok" && styles.statusPillOk,
                status.tone === "muted" && styles.statusPillMuted,
              ]}
            >
              <Ionicons name={status.icon} size={12} color="#FFFFFF" />
              <Text style={styles.statusPillText}>{status.label}</Text>
            </View>
          </View>
          <View style={styles.heroBottom}>
            <Text style={styles.heroTitle} numberOfLines={2}>
              {booking.venueName || "Venue"}
            </Text>
            <Text style={styles.heroSub} numberOfLines={1}>
              {facility || booking.courtName || sport}
            </Text>
          </View>
        </View>

        {/* Ticket stub */}
        <View style={styles.ticket}>
          <View style={styles.ticketTop}>
            <View style={styles.codeCol}>
              <Text style={styles.kicker}>BOOKING ID</Text>
              <View style={styles.codeRow}>
                <Text style={styles.code} numberOfLines={1}>
                  {booking.ticket.code}
                </Text>
                <Pressable onPress={onCopy} hitSlop={10} style={styles.copyBtn}>
                  <Ionicons
                    name={copied ? "checkmark" : "copy-outline"}
                    size={16}
                    color={INK}
                  />
                </Pressable>
              </View>
              {(slotOver || passClosed || checkInTime === "too_early") && (
                <View style={styles.overPill}>
                  <Ionicons name="alert-circle" size={14} color={INK} />
                  <Text style={styles.overText}>{passNote}</Text>
                </View>
              )}
            </View>

            <View style={styles.qrCol}>
              <QrCorners>
                {qrUri ? (
                  <>
                    <Image
                      source={{ uri: qrUri }}
                      style={[
                        styles.qr,
                        qrPending && styles.qrHidden,
                        qrExpired ? styles.qrDim : null,
                      ]}
                      onLoad={() => setQrLoaded(true)}
                      onError={() => setQrLoaded(true)}
                    />
                    {qrPending ? (
                      <View style={styles.qrLoader}>
                        <ActivityIndicator color={INK} />
                      </View>
                    ) : null}
                  </>
                ) : (
                  <View style={styles.qrLoader}>
                    <ActivityIndicator color={INK} />
                  </View>
                )}
              </QrCorners>
              <Text style={styles.qrHint}>
                {passClosed || qrExpired
                  ? "Expired"
                  : checkInTime === "too_early"
                    ? "Opens soon"
                    : "Show at venue"}
              </Text>
            </View>
          </View>

          <View style={styles.perforation}>
            <View style={[styles.notch, styles.notchLeft]} />
            <View style={styles.dashTrack}>
              {Array.from({ length: 28 }).map((_, i) => (
                <View key={i} style={styles.dash} />
              ))}
            </View>
            <View style={[styles.notch, styles.notchRight]} />
          </View>

          <View style={styles.grid}>
            <Fact
              icon="calendar-number-outline"
              iconColor={INK}
              label="Date"
              value={dateLabel(booking.date)}
            />
            <Fact
              icon="timer-outline"
              iconColor={INK}
              label="Time"
              value={timeValue}
            />
            <Fact
              icon={sportIconName(sport)}
              iconColor={INK}
              label="Facility"
              value={booking.courtName || sport}
              detail={facility}
            />
            <Fact
              icon="card-outline"
              iconColor={INK}
              label="Payment"
              value={`Paid ${rupee(paid)}`}
            />
          </View>
        </View>

        {/* Payment — captured amount only; no fee/discount breakdown */}
        <View style={styles.card}>
          <View style={styles.cardHead}>
            <Ionicons name="receipt-outline" size={18} color={INK} />
            <Text style={styles.section}>Payment</Text>
          </View>
          <PayLine label="Status" value="Paid" />
          <PayLine label="Amount" value={rupee(paid)} />
          {court > 0 ? (
            <PayLine
              label={`Court price (${hoursLabel(booking.startMin, booking.endMin)})`}
              value={rupee(court)}
            />
          ) : null}
        </View>

        {/* Address */}
        <View style={styles.card}>
          <View style={styles.addressHead}>
            <View style={styles.cardHead}>
              <Ionicons name="location-outline" size={18} color={INK} />
              <Text style={styles.section}>Venue Address</Text>
            </View>
            <Pressable onPress={directions} style={styles.dirChip}>
              <Ionicons name="navigate-outline" size={13} color={INK} />
              <Text style={styles.dirChipText}>Get Directions</Text>
            </Pressable>
          </View>
          <Text style={styles.venueName}>{booking.venueName}</Text>
          {address ? <Text style={styles.address}>{address}</Text> : null}
        </View>

        {rows.length > 1 ? (
          <View style={styles.actions}>
            <Pressable
              disabled={index === 0}
              onPress={() => setIndex((current) => current - 1)}
              style={styles.ghost}
            >
              <Text style={styles.ghostText}>Previous</Text>
            </Pressable>
            <Pressable
              disabled={index === rows.length - 1}
              onPress={() => setIndex((current) => current + 1)}
              style={styles.solid}
            >
              <Text style={styles.solidText}>Next ticket</Text>
            </Pressable>
          </View>
        ) : null}

        {weatherClosed ? (
          <View style={styles.weather}>
            <Text style={styles.weatherTitle}>The venue closed this slot</Text>
            <Text style={styles.reason}>
              You can move the booking or take a full refund, including the
              convenience fee.
            </Text>
            <View style={[styles.actions, { marginTop: 12 }]}>
              <Pressable
                disabled={Boolean(blockReschedule) || cancelling}
                onPress={() => setRescheduleOpen(true)}
                style={[styles.ghost, blockReschedule && styles.ghostOff]}
              >
                <Text
                  style={[
                    styles.ghostText,
                    blockReschedule && styles.ghostTextOff,
                  ]}
                >
                  Reschedule
                </Text>
              </Pressable>
              <Pressable
                disabled={cancelling}
                onPress={() => askCancel("weather")}
                style={styles.solid}
              >
                <Text style={styles.solidText}>
                  {cancelling ? "Refunding" : "Full refund"}
                </Text>
              </Pressable>
            </View>
            <Pressable
              onPress={directions}
              style={[styles.ghost, { marginTop: 10 }]}
            >
              <Text style={styles.ghostText}>Get Directions</Text>
            </Pressable>
          </View>
        ) : (
          <>
            {booking.status === "confirmed" && !slotOver ? (
              <Pressable
                disabled={cancelling}
                onPress={() => askCancel("customer")}
                style={[styles.cancelBtn, cancelling && styles.ghostOff]}
              >
                <Text
                  style={[styles.cancelText, cancelling && styles.ghostTextOff]}
                >
                  {cancelling ? "Cancelling" : refundLabel}
                </Text>
              </Pressable>
            ) : null}
            <View style={[styles.actions, { marginTop: 10 }]}>
              <Pressable
                disabled={Boolean(blockReschedule)}
                onPress={() => setRescheduleOpen(true)}
                style={[styles.ghost, blockReschedule && styles.ghostOff]}
              >
                <Text
                  style={[
                    styles.ghostText,
                    blockReschedule && styles.ghostTextOff,
                  ]}
                >
                  Reschedule
                </Text>
              </Pressable>
              <Pressable onPress={directions} style={styles.solid}>
                <Ionicons name="navigate" size={16} color="#FFFFFF" />
                <Text style={styles.solidText}>Get Directions</Text>
              </Pressable>
            </View>
            {blockReschedule ? (
              <Text style={styles.reason}>{blockReschedule}</Text>
            ) : (
              <Text style={styles.reason}>
                You can reschedule only until 2 hours before the slot.
              </Text>
            )}
          </>
        )}
      </ScrollView>

      {rescheduleOpen ? (
        <PlayRescheduleScreen
          booking={booking}
          onClose={() => setRescheduleOpen(false)}
          onDone={(next) => {
            setRows((current) =>
              current.map((row, rowIndex) => (rowIndex === index ? next : row))
            );
            setRescheduleOpen(false);
          }}
        />
      ) : null}
      <RewardScratchModal
        visible={rewardOpen}
        token={accessToken}
        bookingId={booking.id}
        onClose={() => setRewardOpen(false)}
      />
    </View>
  );
}

function Fact({ icon, iconColor = INK, label, value, detail }) {
  return (
    <View style={styles.fact}>
      <Ionicons name={icon} size={20} color={iconColor} style={styles.factIcon} />
      <View style={styles.factBody}>
        <Text style={styles.factLabel}>{label}</Text>
        <Text style={styles.factValue}>{value}</Text>
        {detail ? <Text style={styles.factDetail}>{detail}</Text> : null}
      </View>
    </View>
  );
}

function PayLine({ label, value, green }) {
  return (
    <View style={styles.payLine}>
      <Text style={styles.payLabel}>{label}</Text>
      <Text style={[styles.payValue, green && { color: "#16A34A" }]}>
        {value}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 40,
    backgroundColor: BG },
  topBar: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 4,
    paddingBottom: 8,
    minHeight: 52 },
  sideSlot: {
    width: 88,
    height: 48,
    justifyContent: "center",
    paddingLeft: 8 },
  topActions: {
    width: 88,
    height: 48,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "flex-end" },
  iconBtn: {
    width: 40,
    height: 40,
    alignItems: "center",
    justifyContent: "center" },
  brand: {
    flex: 1,
    textAlign: "center",
    color: INK,
    fontSize: 22,
    letterSpacing: 1,
    fontWeight: "800" },
  confirmBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    backgroundColor: ACCENT_SOFT,
    borderRadius: 18,
    padding: 14,
    marginBottom: 12 },
  check: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: ACCENT,
    alignItems: "center",
    justifyContent: "center" },
  confirmTitle: { color: "#111827", fontSize: 18 },
  confirmSub: { color: "#6B7280", marginTop: 2 },

  hero: {
    height: 200,
    borderRadius: 20,
    overflow: "hidden",
    backgroundColor: "#111827",
    marginBottom: 12 },
  heroImage: { ...StyleSheet.absoluteFillObject, width: "100%", height: "100%" },
  heroFallback: { backgroundColor: "#1F2937" },
  heroScrim: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "rgba(0,0,0,0.28)" },
  heroTop: {
    position: "absolute",
    top: 12,
    left: 12,
    right: 12,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center" },
  sportPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: INK,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 6 },
  sportPillText: {
    color: "#FFFFFF",
    fontSize: 11,
    letterSpacing: 0.4 },
  statusPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    backgroundColor: INK,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 6 },
  statusPillOk: { backgroundColor: "#16A34A" },
  statusPillMuted: { backgroundColor: "#6B7280" },
  statusPillText: {
    color: "#FFFFFF",
    fontSize: 11 },
  heroBottom: {
    position: "absolute",
    left: 16,
    right: 16,
    bottom: 16 },
  heroTitle: {
    color: "#FFFFFF",
    fontSize: 24,
    letterSpacing: -0.3 },
  heroSub: {
    color: "rgba(255,255,255,0.88)",
    fontSize: 13,
    marginTop: 4 },

  ticket: {
    backgroundColor: "#FFFFFF",
    borderRadius: 20,
    marginBottom: 12,
    overflow: "hidden",
    shadowColor: "#0F172A",
    shadowOpacity: 0.06,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 2 },
  ticketTop: {
    flexDirection: "row",
    paddingHorizontal: 18,
    paddingTop: 18,
    paddingBottom: 8,
    gap: 12 },
  codeCol: { flex: 1, paddingRight: 4 },
  kicker: {
    color: "#9CA3AF",
    fontSize: 11,
    letterSpacing: 0.8 },
  codeRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginTop: 6 },
  code: {
    color: "#111827",
    fontSize: 26,
    letterSpacing: -0.4,
    flexShrink: 1 },
  copyBtn: {
    width: 28,
    height: 28,
    alignItems: "center",
    justifyContent: "center" },
  overPill: {
    alignSelf: "flex-start",
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginTop: 12,
    backgroundColor: ACCENT_SOFT,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 6 },
  overText: {
    color: INK,
    fontSize: 12 },
  qrCol: { alignItems: "center", width: 108 },
  qrBracketBox: {
    width: 96,
    height: 96,
    alignItems: "center",
    justifyContent: "center" },
  qrCorner: {
    position: "absolute",
    width: 16,
    height: 16,
    borderColor: INK },
  qrTL: {
    top: 0,
    left: 0,
    borderTopWidth: 2.5,
    borderLeftWidth: 2.5,
    borderTopLeftRadius: 4 },
  qrTR: {
    top: 0,
    right: 0,
    borderTopWidth: 2.5,
    borderRightWidth: 2.5,
    borderTopRightRadius: 4 },
  qrBL: {
    bottom: 0,
    left: 0,
    borderBottomWidth: 2.5,
    borderLeftWidth: 2.5,
    borderBottomLeftRadius: 4 },
  qrBR: {
    bottom: 0,
    right: 0,
    borderBottomWidth: 2.5,
    borderRightWidth: 2.5,
    borderBottomRightRadius: 4 },
  qr: { width: 78, height: 78 },
  qrHidden: { opacity: 0, position: "absolute" },
  qrDim: { opacity: 0.28 },
  qrLoader: {
    width: 78,
    height: 78,
    alignItems: "center",
    justifyContent: "center" },
  qrHint: {
    color: "#9CA3AF",
    fontSize: 11,
    marginTop: 6 },

  perforation: {
    height: NOTCH * 2,
    marginVertical: 4,
    justifyContent: "center" },
  notch: {
    position: "absolute",
    width: NOTCH * 2,
    height: NOTCH * 2,
    borderRadius: NOTCH,
    backgroundColor: BG,
    top: 0,
    zIndex: 2 },
  notchLeft: { left: -NOTCH },
  notchRight: { right: -NOTCH },
  dashTrack: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginHorizontal: NOTCH + 8,
    height: 2 },
  dash: {
    width: 5,
    height: 2,
    borderRadius: 1,
    backgroundColor: "#D1D5DB" },

  grid: {
    flexDirection: "row",
    flexWrap: "wrap",
    paddingHorizontal: 14,
    paddingBottom: 16,
    paddingTop: 8,
    rowGap: 16 },
  fact: {
    width: "50%",
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 10,
    paddingRight: 8 },
  factIcon: {
    marginTop: 1 },
  factBody: { flex: 1 },
  factLabel: {
    color: "#9CA3AF",
    fontSize: 12 },
  factValue: {
    color: "#111827",
    fontSize: 13,
    marginTop: 2,
    lineHeight: 18 },
  factDetail: {
    color: "#6B7280",
    fontSize: 11,
    marginTop: 2 },

  card: {
    backgroundColor: "#FFFFFF",
    borderRadius: 18,
    padding: 16,
    marginBottom: 12,
    shadowColor: "#0F172A",
    shadowOpacity: 0.05,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 3 },
    elevation: 1 },
  cardHead: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8 },
  section: { color: "#111827", fontSize: 16 },
  payLine: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginTop: 12 },
  payLabel: { color: "#6B7280", fontSize: 14 },
  payValue: { color: "#111827", fontSize: 14 },
  payTotal: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginTop: 14,
    backgroundColor: INK,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12 },
  totalLabel: { color: "#FFFFFF", fontSize: 16 },
  totalValue: { color: "#FFFFFF", fontSize: 16 },

  addressHead: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 12 },
  dirChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    borderWidth: 1.5,
    borderColor: INK,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 6 },
  dirChipText: { color: INK, fontSize: 12 },
  venueName: {
    color: "#111827",
    fontSize: 16 },
  address: {
    color: "#6B7280",
    marginTop: 6,
    lineHeight: 20 },

  actions: { flexDirection: "row", gap: 10 },
  ghost: {
    flex: 1,
    borderWidth: 1.5,
    borderColor: "#D1D5DB",
    borderRadius: 14,
    minHeight: 50,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#FFFFFF" },
  ghostOff: { borderColor: "#E5E7EB", backgroundColor: "#F9FAFB" },
  ghostText: { color: "#111827" },
  ghostTextOff: { color: "#9CA3AF" },
  reason: {
    color: "#6B7280",
    textAlign: "center",
    marginTop: 10,
    lineHeight: 20,
    fontSize: 12 },
  cancelBtn: {
    marginTop: 4,
    borderWidth: 1.5,
    borderColor: INK,
    borderRadius: 14,
    minHeight: 48,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#FFFFFF" },
  cancelText: { color: INK },
  weather: {
    marginTop: 10,
    backgroundColor: "#FFFFFF",
    borderRadius: 18,
    padding: 16,
    marginBottom: 12 },
  weatherTitle: {
    color: "#111827",
    fontSize: 16,
    textAlign: "center" },
  solid: {
    flex: 1,
    backgroundColor: INK,
    borderRadius: 14,
    minHeight: 50,
    alignItems: "center",
    justifyContent: "center",
    flexDirection: "row",
    gap: 6 },
  solidText: { color: "#FFFFFF" } });
