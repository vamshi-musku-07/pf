import { Ionicons } from "@expo/vector-icons";
import { useEffect, useMemo, useRef, useState } from "react";
import { Alert, AppState, Dimensions, Image, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import RazorpayCheckoutModal from "./RazorpayCheckoutModal";
import Text, { FONT } from "./PlayText";
import { useAuth } from "./useCourtsAuth";
import {
  cancelPlayHold,
  confirmPlayHold,
  fetchVenueSlots,
  holdPlaySlot,
  payPlayHold,
  playBookingMessage } from "./courtsApi";
import { markPaymentFailed } from "./courtsApi";
import { useHomeTheme } from "./usePlayTheme";
import PlayTicketScreen from "./PlayTicketScreen";
import VenueReviewScreen from "./VenueReviewScreen";

function mapSessionUser(vybeUser) {
  if (!vybeUser) return null;
  return {
    ...vybeUser,
    displayName: vybeUser.displayName || vybeUser.name || "Player",
    phone: vybeUser.phoneNational || vybeUser.phone || "",
    phoneDisplay:
      vybeUser.phoneDisplay || vybeUser.phone || vybeUser.phoneNational || "",
    email: vybeUser.email || "",
  };
}

const MONTHS = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];
const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const DAY_COUNT = 14;
const MIN_DURATION = 60;
const MAX_DURATION = 180;
const DURATION_STEP = 60;
const SLOT_STEP = 60;
const { width: SCREEN_W } = Dimensions.get("window");
const SLOT_W = (SCREEN_W - 32 - 12) / 2;

const PITCHES = [
  {
    id: "1",
    name: "Pitch 1",
    meta: "Indoor | Artificial grass | Practice net",
    price: "₹1750.00" },
  {
    id: "2",
    name: "Pitch 2",
    meta: "Indoor | Artificial grass | Practice net",
    price: "₹1750.00" },
];

function startOfDay(date) {
  const next = new Date(date);
  next.setHours(0, 0, 0, 0);
  return next;
}

function sameDay(a, b) {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

function formatHours(minutes) {
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.round((minutes / 60) * 100) / 100;
  return `${hours} hr`;
}

function formatClock(date, withMeridiem) {
  let hours = date.getHours();
  const mins = date.getMinutes();
  const meridiem = hours >= 12 ? "PM" : "AM";
  hours = hours % 12 || 12;
  const time = mins === 0 ? `${hours}` : `${hours}:${String(mins).padStart(2, "0")}`;
  return withMeridiem ? `${time} ${meridiem}` : time;
}

function formatRange(start, end) {
  const sameMeridiem = start.getHours() >= 12 === end.getHours() >= 12;
  return `${formatClock(start, !sameMeridiem)} - ${formatClock(end, true)}`;
}

function isoDate(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function slotsFromCourts(courts, day, durationMin) {
  const byStart = new Map();
  const now = new Date();
  const length = Math.max(60, durationMin || 60);
  courts.forEach((court) => {
    (court.slots || []).forEach((slot) => {
      if (slot.available === false) return;
      if (slot.startMin % 60 !== 0) return;
      if (freeMinutes(court, slot.startMin) < length) return;
      const start = startOfDay(day);
      start.setMinutes(slot.startMin);
      const end = startOfDay(day);
      end.setMinutes(slot.startMin + length);
      if (sameDay(day, now) && start.getTime() <= now.getTime()) return;
      const row = byStart.get(slot.startMin) || {
        id: slot.startMin,
        startMin: slot.startMin,
        start,
        end,
        period: start.getHours() < 12 ? "morning" : "evening",
        label: rangeLabel(day, slot.startMin, length),
        courts: [] };
      row.courts.push(court);
      byStart.set(slot.startMin, row);
    });
  });
  return [...byStart.values()].sort((a, b) => a.startMin - b.startMin);
}

function freeMinutes(court, startMin) {
  const open = new Set(
    (court.slots || []).filter((slot) => slot.available !== false).map((slot) => slot.startMin)
  );
  let cursor = startMin;
  while (open.has(cursor)) cursor += 60;
  return Math.max(0, cursor - startMin);
}

function rangeLabel(day, startMin, durationMin) {
  const start = startOfDay(day);
  start.setMinutes(startMin);
  const end = startOfDay(day);
  end.setMinutes(startMin + durationMin);
  return formatRange(start, end);
}

function moneyLabel(amount) {
  const value = Number(amount) || 0;
  return Number.isInteger(value) ? `₹${value}` : `₹${value.toFixed(2)}`;
}

function buildDays(today) {
  return Array.from({ length: DAY_COUNT }, (_, index) => {
    const date = startOfDay(today);
    date.setDate(date.getDate() + index);
    return date;
  });
}

function buildSlots(day, durationMin, now) {
  const slots = [];
  const cursor = new Date(day);
  cursor.setHours(6, 0, 0, 0);
  const last = new Date(day);
  last.setHours(22, 0, 0, 0);
  const today = sameDay(day, now);

  while (cursor <= last) {
    if (!today || cursor.getTime() >= now.getTime()) {
      const start = new Date(cursor);
      const end = new Date(cursor.getTime() + durationMin * 60000);
      slots.push({
        id: start.getTime(),
        start,
        end,
        period: start.getHours() < 12 ? "morning" : "evening",
        label: formatRange(start, end) });
    }
    cursor.setMinutes(cursor.getMinutes() + SLOT_STEP);
  }

  return slots;
}

export default function VenueSlotsScreen({ venue, onClose }) {
  const insets = useSafeAreaInsets();
  const { colors, isDark } = useHomeTheme();
  const { user, ensureCourtsAuth } = useAuth();
  const today = useMemo(() => new Date(), []);
  const days = useMemo(() => buildDays(today), [today]);
  const [selectedDay, setSelectedDay] = useState(days[0].getTime());
  const [durationMin, setDurationMin] = useState(60);
  const [period, setPeriod] = useState("morning");
  const [selectedSlotId, setSelectedSlotId] = useState(null);
  const [selectedPitches, setSelectedPitches] = useState([]);
  const [reviewOpen, setReviewOpen] = useState(false);
  const [remoteCourts, setRemoteCourts] = useState([]);
  const [booking, setBooking] = useState(false);
  const [checkout, setCheckout] = useState(null);
  const [tickets, setTickets] = useState([]);
  const checkoutRef = useRef(null);
  const checkoutPrefillRef = useRef(null);

  const day = useMemo(
    () => days.find((item) => item.getTime() === selectedDay) || days[0],
    [days, selectedDay]
  );
  const dummySlots = useMemo(
    () => buildSlots(day, durationMin, today),
    [day, durationMin, today]
  );
  const liveSlots = useMemo(() => {
    if (!venue.live) return [];
    const picked = remoteCourts.filter((court) => court.sport === venue.sportPick);
    const courts = venue.sportPick && picked.length ? picked : remoteCourts;
    return slotsFromCourts(courts, day, durationMin);
  }, [venue.live, venue.sportPick, remoteCourts, day, durationMin]);
  const slots = venue.live ? liveSlots : dummySlots;
  const visibleSlots = slots.filter((slot) => slot.period === period);
  const selectedSlot = slots.find((slot) => slot.id === selectedSlotId) || null;
  const railSlots = selectedSlot
    ? [selectedSlot, ...visibleSlots.filter((slot) => slot.id !== selectedSlot.id)]
    : visibleSlots;
  const sport = venue.sports?.[0] || "Play";
  const bookedHours = (venue.live ? durationMin : 60) / 60;
  const pitchOptions = venue.live
    ? (selectedSlot?.courts || []).map((court) => ({
        id: court.name,
        name: court.name,
        meta: court.sport || sport,
        price: moneyLabel((Number(venue.pricePerHour) || 0) * bookedHours),
        amount: Math.round((Number(venue.pricePerHour) || 0) * bookedHours),
        startMin: selectedSlot.startMin }))
    : PITCHES;
  const liveLabel =
    venue.live && selectedSlot ? rangeLabel(day, selectedSlot.startMin, durationMin) : "";

  useEffect(() => {
    if (!venue.live) return undefined;
    let mounted = true;
    const load = () => {
      fetchVenueSlots(venue.id, isoDate(day))
        .then((data) => {
          if (mounted) setRemoteCourts(data.courts || []);
        })
        .catch(() => {
          if (mounted) setRemoteCourts([]);
        });
    };
    load();
    const timer = setInterval(load, 15000);
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "active") load();
    });
    return () => {
      mounted = false;
      clearInterval(timer);
      sub.remove();
    };
  }, [venue.live, venue.id, day]);

  useEffect(() => {
    if (visibleSlots.length > 0) return;
    const other = period === "morning" ? "evening" : "morning";
    if (slots.some((slot) => slot.period === other)) setPeriod(other);
  }, [period, slots, visibleSlots.length]);

  const pickDay = (next) => {
    setSelectedDay(next.getTime());
    setSelectedSlotId(null);
    setSelectedPitches([]);
    const upcoming = buildSlots(next, durationMin, today);
    if (!upcoming.some((slot) => slot.period === "morning") && upcoming.some((slot) => slot.period === "evening")) {
      setPeriod("evening");
    }
  };

  const changeDuration = (delta) => {
    const step = DURATION_STEP;
    const min = MIN_DURATION;
    const max = venue.live
      ? Math.max(60, ((venue.closeHour || 22) - (venue.openHour || 6)) * 60)
      : MAX_DURATION;
    setDurationMin((current) => Math.min(max, Math.max(min, current + (delta > 0 ? step : -step))));
    setSelectedSlotId(null);
    setSelectedPitches([]);
  };

  const pickSlot = (slot) => {
    setSelectedSlotId(slot.id);
    setSelectedPitches(venue.live ? [slot.courts?.[0]?.name].filter(Boolean) : [PITCHES[0].id]);
  };

  const togglePitch = (id) => {
    setSelectedPitches((current) =>
      current.includes(id) ? current.filter((item) => item !== id) : [...current, id]
    );
  };

  const ink = colors.text;
  const muted = colors.textSecondary;
  const line = colors.borderStrong;
  const card = isDark ? "transparent" : colors.surface;
  const selectedFill = isDark ? "#FFFFFF" : "#111827";
  const selectedInk = isDark ? "#111827" : "#FFFFFF";

  return (
    <View style={[styles.root, { backgroundColor: colors.bg }]}>
      <View style={[styles.header, { paddingTop: insets.top }]}>
        <Pressable onPress={onClose} hitSlop={10} style={styles.backBtn}>
          <Ionicons name="chevron-back" size={24} color={ink} />
        </Pressable>
        <View style={styles.headerText}>
          <Text style={[styles.sportTitle, { color: ink }]} numberOfLines={1}>
            {sport}
          </Text>
          <Text style={[styles.venueTitle, { color: muted }]} numberOfLines={1}>
            {venue.name}
          </Text>
        </View>
      </View>

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={styles.dateScroll}
        contentContainerStyle={styles.dates}
      >
        {days.map((item, index) => {
          const showMonth = index === 0 || item.getMonth() !== days[index - 1].getMonth();
          const active = item.getTime() === day.getTime();
          return (
            <View key={item.getTime()} style={styles.dateItem}>
              {showMonth ? (
                <View style={[styles.monthPill, { backgroundColor: isDark ? "#2A2A33" : "#E5E7EB" }]}>
                  {MONTHS[item.getMonth()].split("").map((letter) => (
                    <Text key={letter} style={[styles.monthLetter, { color: muted }]}>
                      {letter}
                    </Text>
                  ))}
                </View>
              ) : (
                <View style={[styles.dateDivider, { backgroundColor: line }]} />
              )}
              <Pressable
                onPress={() => pickDay(item)}
                style={[styles.dateBtn, active && { backgroundColor: selectedFill }]}
              >
                <Text style={[styles.dateNum, { color: active ? selectedInk : ink }]}>
                  {String(item.getDate()).padStart(2, "0")}
                </Text>
                <Text style={[styles.dateWeek, { color: active ? selectedInk : muted }]}>
                  {WEEKDAYS[item.getDay()]}
                </Text>
              </Pressable>
            </View>
          );
        })}
      </ScrollView>

      <View style={[styles.duration, { borderColor: line }]}>
        <Text style={[styles.durationLabel, { color: ink }]}>Duration</Text>
        <View style={[styles.stepper, { backgroundColor: isDark ? "#F4F4F5" : "#111827" }]}>
          <Pressable onPress={() => changeDuration(-DURATION_STEP)} hitSlop={8} style={styles.stepBtn}>
            <Text style={[styles.stepGlyph, { color: isDark ? "#111827" : "#FFFFFF" }]}>−</Text>
          </Pressable>
          <Text style={[styles.stepValue, { color: isDark ? "#111827" : "#FFFFFF" }]}>
            {formatHours(durationMin)}
          </Text>
          <Pressable onPress={() => changeDuration(DURATION_STEP)} hitSlop={8} style={styles.stepBtn}>
            <Text style={[styles.stepGlyph, { color: isDark ? "#111827" : "#FFFFFF" }]}>+</Text>
          </Pressable>
        </View>
      </View>

      <ScrollView
        style={styles.body}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingBottom: selectedPitches.length ? 150 : 32 }}
      >
        <Text style={[styles.sectionTitle, { color: ink }]}>Time slots available</Text>
        <View style={styles.periods}>
          {["morning", "evening"].map((item) => {
            const active = period === item;
            return (
              <Pressable
                key={item}
                onPress={() => {
                  setPeriod(item);
                  setSelectedSlotId(null);
                  setSelectedPitches([]);
                }}
                style={[
                  styles.periodBtn,
                  {
                    borderColor: active ? ink : line,
                    backgroundColor: isDark ? "#2A2A33" : "#E5E7EB" },
                ]}
              >
                <Text style={[styles.periodText, { color: active ? ink : muted }]}>
                  {item === "morning" ? "Morning" : "Evening"}
                </Text>
              </Pressable>
            );
          })}
        </View>

        {visibleSlots.length === 0 ? (
          <Text style={[styles.empty, { color: muted }]}>No slots left for this time.</Text>
        ) : selectedSlot ? (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.slotRail}
          >
            {railSlots.map((slot) => {
              const active = slot.id === selectedSlot.id;
              return (
                <Pressable
                  key={slot.id}
                  onPress={() => pickSlot(slot)}
                  style={[
                    styles.slotCard,
                    styles.slotRailCard,
                    {
                      borderColor: active ? selectedFill : line,
                      backgroundColor: active ? selectedFill : card,
                    },
                  ]}
                >
                  <Text style={[styles.slotTime, { color: active ? selectedInk : ink }]}>
                    {slot.label}
                  </Text>
                  <Text style={[styles.slotMeta, { color: active ? selectedInk : muted }]}>
                    {venue.live
                      ? `${slot.courts.length} pitch${slot.courts.length === 1 ? "" : "es"}`
                      : "2 Outdoor"}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>
        ) : (
          <View style={styles.slotGrid}>
            {visibleSlots.map((slot) => (
              <Pressable
                key={slot.id}
                onPress={() => pickSlot(slot)}
                style={[styles.slotCard, { width: SLOT_W, borderColor: line, backgroundColor: card }]}
              >
                <Text style={[styles.slotTime, { color: ink }]}>{slot.label}</Text>
                <Text style={[styles.slotMeta, { color: muted }]}>
                  {venue.live
                    ? `${slot.courts.length} pitch${slot.courts.length === 1 ? "" : "es"}`
                    : "2 Outdoor"}
                </Text>
              </Pressable>
            ))}
          </View>
        )}

        {selectedSlot ? (
          <View style={styles.pitches}>
            <Text style={[styles.sectionTitle, { color: ink }]}>
              {pitchOptions.length} pitch{pitchOptions.length === 1 ? "" : "es"} available
            </Text>
            {pitchOptions.map((pitch) => {
              const checked = selectedPitches.includes(pitch.id);
              return (
                <Pressable
                  key={pitch.id}
                  onPress={() => togglePitch(pitch.id)}
                  style={styles.pitchRow}
                >
                  <Image source={venue.image} style={styles.pitchImage} />
                  <View style={styles.pitchCopy}>
                    <Text style={[styles.pitchName, { color: ink }]}>{pitch.name}</Text>
                    <Text style={[styles.pitchMeta, { color: muted }]}>{pitch.meta}</Text>
                    <Text style={[styles.pitchPrice, { color: ink }]}>{pitch.price}</Text>
                  </View>
                  <View
                    style={[
                      styles.check,
                      {
                        borderWidth: isDark ? 1.5 : 2.5,
                        borderColor: checked ? "#7C3AED" : line,
                        backgroundColor: checked ? "#7C3AED" : "transparent" },
                    ]}
                  >
                    {checked ? <Ionicons name="checkmark" size={16} color="#FFFFFF" /> : null}
                  </View>
                </Pressable>
              );
            })}
          </View>
        ) : null}
      </ScrollView>

      {selectedSlot && selectedPitches.length > 0 ? (
        <View style={[styles.footer, { paddingBottom: insets.bottom, backgroundColor: colors.bg }]}>
          <View style={[styles.notice, { backgroundColor: isDark ? "#1C1C24" : "#F3F4F6" }]}>
            <Text style={styles.noticeText}>
              {selectedPitches.length > 1
                ? "Selected pitches are not covered for rain"
                : "Selected pitch is not covered for rain"}
            </Text>
          </View>
          <View style={styles.footerBar}>
            <View style={styles.footerCopy}>
              <Text style={[styles.footerCount, { color: ink }]}>
                {selectedPitches.length} pitch{selectedPitches.length > 1 ? "es" : ""} selected
              </Text>
              <Text style={[styles.footerTime, { color: muted }]}>
                {venue.live ? liveLabel : selectedSlot.label}
              </Text>
            </View>
            <Pressable
              style={[styles.proceed, { backgroundColor: colors.cta }]}
              className="active:opacity-90"
              onPress={() => setReviewOpen(true)}
            >
              <Text style={[styles.proceedText, { color: colors.ctaText }]}>Proceed</Text>
            </Pressable>
          </View>
        </View>
      ) : null}

      {reviewOpen && selectedSlot ? (
        <VenueReviewScreen
          venue={venue}
          sport={sport}
          day={day}
          slotLabel={venue.live ? liveLabel : selectedSlot.label}
          pitches={pitchOptions.filter((pitch) => selectedPitches.includes(pitch.id))}
          onClose={() => setReviewOpen(false)}
          onBooked={async (couponCode) => {
            if (booking) return;
            if (!venue.live || !selectedSlot) {
              setReviewOpen(false);
              return;
            }
            const session = await ensureCourtsAuth();
            const token = session?.accessToken;
            if (!token) {
              Alert.alert("Sign in", "Sign in to PlayFlash to book this slot.");
              return;
            }
            const bookingUser = mapSessionUser(session?.user) || user;
            const chosen = pitchOptions.filter((pitch) => selectedPitches.includes(pitch.id));
            const openCheckout = (order) =>
              new Promise((resolve, reject) => {
                checkoutRef.current = { resolve, reject };
                setCheckout(order);
              });
            setBooking(true);
            checkoutPrefillRef.current = {
              contact:
                bookingUser?.phoneNational ||
                bookingUser?.phone ||
                bookingUser?.phoneDisplay ||
                "",
              email: bookingUser?.email || "",
              name: bookingUser?.displayName || "",
            };
            const booked = [];
            let couponLeft = couponCode || null;
            try {
              for (const pitch of chosen) {
                const held = await holdPlaySlot(token, venue.id, {
                  date: isoDate(day),
                  courtName: pitch.name,
                  startMin: pitch.startMin,
                  durationMin,
                  customerName: bookingUser?.displayName || "",
                  customerPhone: bookingUser?.phoneDisplay || bookingUser?.phone || "",
                  // Per-attempt key (user-scoped on server). Slot identity alone must not
                  // permanently lock rebooking after cancel across users.
                  idempotencyKey: `play:${venue.id}:${isoDate(day)}:${pitch.name}:${pitch.startMin}:${durationMin}:${Date.now()}-${Math.random().toString(36).slice(2, 10)}` });
                let saved = held;
                if (held.paymentRequired) {
                  const useCoupon = couponLeft;
                  couponLeft = null;
                  const paid = await payPlayHold(
                    token,
                    held.booking.holdId,
                    useCoupon
                  );
                  const payment = paid.payment;
                  if (!payment?.razorpayOrderId || !payment?.razorpayKeyId) {
                    const error = new Error("Payment gateway is not ready.");
                    error.code = "GATEWAY_ERROR";
                    throw error;
                  }
                  let payload;
                  try {
                    payload = await openCheckout(payment);
                  } catch (error) {
                    const code = error?.code || "GATEWAY_ERROR";
                    if (code === "UPI_PENDING") {
                      throw error;
                    }
                    if (code === "USER_CANCELLED" || code === "PAYMENT_CANCELLED") {
                      await cancelPlayHold(token, held.booking.holdId).catch(() => {});
                    } else if (payment.razorpayOrderId) {
                      await markPaymentFailed(token, {
                        razorpay_order_id: payment.razorpayOrderId,
                        reason: error?.message || "Payment failed",
                        code }).catch(() => {});
                    }
                    throw error;
                  }
                  saved = await confirmPlayHold(token, held.booking.holdId, payload);
                }
                if (saved?.booking?.ticket) booked.push(saved.booking);
              }
              setReviewOpen(false);
              setSelectedSlotId(null);
              setSelectedPitches([]);
              if (booked.length) setTickets(booked);
              const fresh = await fetchVenueSlots(venue.id, isoDate(day));
              setRemoteCourts(fresh.courts || []);
            } catch (error) {
              Alert.alert("Could not book", playBookingMessage(error));
            } finally {
              setBooking(false);
            }
          }}
        />
      ) : null}
      {checkout ? (
        <RazorpayCheckoutModal
          visible
          order={checkout}
          prefill={
            checkoutPrefillRef.current || {
              contact: user?.phone || user?.phoneDisplay || "",
              email: user?.email || "",
              name: user?.displayName || "",
            }
          }
          onSuccess={(payload) => {
            const pending = checkoutRef.current;
            checkoutRef.current = null;
            setCheckout(null);
            pending?.resolve(payload);
          }}
          onFailure={(payload) => {
            const pending = checkoutRef.current;
            checkoutRef.current = null;
            setCheckout(null);
            const error = new Error(payload?.reason || "Payment failed");
            const text = `${payload?.code || ""} ${payload?.reason || ""}`.toLowerCase();
            error.code =
              text.includes("upi") || text.includes("pending")
                ? "UPI_PENDING"
                : payload?.code || "GATEWAY_ERROR";
            pending?.reject(error);
          }}
          onDismiss={() => {
            const pending = checkoutRef.current;
            checkoutRef.current = null;
            setCheckout(null);
            const error = new Error("Payment cancelled");
            error.code = "USER_CANCELLED";
            pending?.reject(error);
          }}
        />
      ) : null}
      {tickets.length ? (
        <PlayTicketScreen
          justBooked
          bookings={tickets}
          onClose={() => {
            setTickets([]);
            onClose();
          }}
        />
      ) : null}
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
    zIndex: 30 },
  header: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 8,
    paddingBottom: 10,
    zIndex: 2 },
  backBtn: {
    width: 40,
    height: 40,
    alignItems: "center",
    justifyContent: "center" },
  headerText: {
    flex: 1 },
  sportTitle: {
    fontSize: 18,
    fontFamily: FONT.heading,
    letterSpacing: 0.2 },
  venueTitle: {
    marginTop: 1,
    fontSize: 13,
    fontFamily: FONT.body },
  dateScroll: {
    flexGrow: 0,
    flexShrink: 0,
    height: 76 },
  dates: {
    paddingHorizontal: 16,
    alignItems: "center",
    gap: 8 },
  dateItem: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8 },
  monthPill: {
    width: 28,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 8 },
  monthLetter: {
    fontSize: 10,
    lineHeight: 12 },
  dateDivider: {
    width: 1,
    height: 28 },
  dateBtn: {
    width: 52,
    borderRadius: 16,
    alignItems: "center",
    paddingVertical: 8 },
  dateNum: {
    fontSize: 18,
    fontFamily: FONT.headingSemi },
  dateWeek: {
    marginTop: 1,
    fontSize: 12,
    fontFamily: FONT.body },
  body: {
    flex: 1 },
  duration: {
    marginHorizontal: 16,
    marginBottom: 18,
    borderWidth: 1,
    borderRadius: 16,
    paddingHorizontal: 16,
    paddingVertical: 14,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between" },
  durationLabel: {
    fontSize: 16,
    fontFamily: FONT.headingSemi,
    letterSpacing: 0.2 },
  stepper: {
    flexDirection: "row",
    alignItems: "center",
    borderRadius: 12,
    paddingHorizontal: 8,
    paddingVertical: 6,
    gap: 8 },
  stepBtn: {
    width: 22,
    alignItems: "center" },
  stepGlyph: {
    fontSize: 18 },
  stepValue: {
    minWidth: 58,
    textAlign: "center",
    fontSize: 14,
    fontFamily: FONT.bodySemi },
  sectionTitle: {
    marginHorizontal: 16,
    marginBottom: 12,
    fontSize: 18,
    fontFamily: FONT.heading,
    letterSpacing: 0.2 },
  periods: {
    flexDirection: "row",
    gap: 12,
    paddingHorizontal: 16,
    marginBottom: 14 },
  periodBtn: {
    flex: 1,
    borderWidth: 1,
    borderRadius: 999,
    paddingVertical: 10,
    alignItems: "center" },
  periodText: {
    fontSize: 15 },
  empty: {
    marginTop: 24,
    textAlign: "center",
    fontSize: 14 },
  slotGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    paddingHorizontal: 16,
    gap: 12 },
  slotCard: {
    borderWidth: 1,
    borderRadius: 16,
    paddingVertical: 14,
    paddingHorizontal: 10,
    alignItems: "center" },
  slotRail: {
    paddingHorizontal: 16,
    gap: 12 },
  slotRailCard: {
    width: 168 },
  slotTime: {
    fontSize: 14,
    textAlign: "center",
    fontFamily: FONT.headingSemi,
    letterSpacing: 0.15 },
  slotMeta: {
    marginTop: 4,
    fontSize: 12,
    fontFamily: FONT.body },
  pitches: {
    marginTop: 22 },
  pitchRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 16,
    paddingVertical: 10,
    gap: 12 },
  pitchImage: {
    width: 64,
    height: 64,
    borderRadius: 12 },
  pitchCopy: {
    flex: 1 },
  pitchName: {
    fontSize: 16,
    fontFamily: FONT.headingSemi,
    letterSpacing: 0.15 },
  pitchMeta: {
    marginTop: 3,
    fontSize: 12,
    fontFamily: FONT.body },
  pitchPrice: {
    marginTop: 3,
    fontSize: 14,
    fontFamily: FONT.bodySemi },
  check: {
    width: 26,
    height: 26,
    borderRadius: 8,
    borderWidth: 1.5,
    alignItems: "center",
    justifyContent: "center" },
  footer: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: 16,
    paddingTop: 8 },
  notice: {
    borderRadius: 16,
    paddingVertical: 10,
    paddingHorizontal: 14,
    marginBottom: 10 },
  noticeText: {
    textAlign: "center",
    color: "#C4B46A",
    fontSize: 13 },
  footerBar: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12 },
  footerCopy: {
    flex: 1 },
  footerCount: {
    fontSize: 16,
    fontFamily: FONT.headingSemi,
    letterSpacing: 0.15 },
  footerTime: {
    marginTop: 2,
    fontSize: 13,
    fontFamily: FONT.body },
  proceed: {
    borderRadius: 999,
    paddingHorizontal: 28,
    paddingVertical: 14 },
  proceedText: {
    fontSize: 16,
    fontFamily: FONT.bodyBold } });
