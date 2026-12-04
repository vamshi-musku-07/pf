import { Ionicons } from "@expo/vector-icons";
import { useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, Alert, BackHandler, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import RazorpayCheckoutModal from "./RazorpayCheckoutModal";
import Text, { fonts } from "./PlayText";
import { useAuth } from "./useCourtsAuth";
import {
  cancelPlayReschedule,
  completePlayReschedule,
  fetchRescheduleSlots,
  reschedulePlayBooking } from "./courtsApi";
import { markPaymentFailed } from "./courtsApi";
import { useHomeTheme } from "./usePlayTheme";

const PINK = "#EC1B6D";
const WEEK = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

function isoDate(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function rupee(amount) {
  const value = Math.round(Number(amount || 0));
  return `₹${value}`;
}

function clock(minutes) {
  const value = Number(minutes) || 0;
  const h24 = Math.floor(value / 60);
  const mins = value % 60;
  const meridiem = h24 >= 12 ? "PM" : "AM";
  const h12 = h24 % 12 || 12;
  return `${h12}:${String(mins).padStart(2, "0")} ${meridiem}`;
}

function freeMinutes(court, startMin) {
  const open = new Set((court.slots || []).filter((slot) => slot.available !== false).map((slot) => slot.startMin));
  let cursor = startMin;
  while (open.has(cursor)) cursor += 60;
  return Math.max(0, cursor - startMin);
}

export default function PlayRescheduleScreen({ booking, onClose, onDone }) {
  const insets = useSafeAreaInsets();
  const { colors, isDark } = useHomeTheme();
  const { user, accessToken, ensureCourtsAuth } = useAuth();
  const original = Math.max(60, Number(booking.endMin) - Number(booking.startMin));
  const days = useMemo(() => Array.from({ length: 14 }, (_, index) => {
    const date = new Date();
    date.setHours(0, 0, 0, 0);
    date.setDate(date.getDate() + index);
    return date;
  }), []);
  const [day, setDay] = useState(days[0]);
  const [durationMin, setDurationMin] = useState(original);
  const [period, setPeriod] = useState("morning");
  const [pack, setPack] = useState(null);
  const [loading, setLoading] = useState(true);
  const [startMin, setStartMin] = useState(null);
  const [courtName, setCourtName] = useState("");
  const [busy, setBusy] = useState(false);
  const [checkout, setCheckout] = useState(null);
  const checkoutRef = useRef(null);
  const heldRef = useRef(false);
  const maxDuration = Math.max(original, ((pack?.closeHour || 22) - (pack?.openHour || 6)) * 60);
  const oldCourt = booking.courtAmountPaise != null ? Number(booking.courtAmountPaise) / 100 : Number(booking.amount) || 0;
  const newCourt = Math.round(((Number(pack?.pricePerHour) || 0) * durationMin) / 60);
  const delta = pack ? newCourt - oldCourt : 0;

  const close = () => {
    if (heldRef.current && accessToken && booking.id) {
      cancelPlayReschedule(accessToken, booking.id).catch(() => {});
      heldRef.current = false;
    }
    onClose();
  };

  useEffect(() => {
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      close();
      return true;
    });
    return () => sub.remove();
  }, [accessToken, booking.id, onClose]);

  useEffect(() => {
    if (!accessToken) return undefined;
    let mounted = true;
    setLoading(true);
    fetchRescheduleSlots(accessToken, booking.id, isoDate(day))
      .then((data) => {
        if (mounted) setPack(data);
      })
      .catch(() => {
        if (mounted) setPack(null);
      })
      .finally(() => {
        if (mounted) setLoading(false);
      });
    return () => {
      mounted = false;
    };
  }, [accessToken, booking.id, day]);

  const slots = useMemo(() => {
    const now = new Date();
    const rows = [];
    (pack?.courts || []).forEach((court) => {
      (court.slots || []).forEach((slot) => {
        if (slot.available === false || slot.startMin % 60 !== 0) return;
        if (freeMinutes(court, slot.startMin) < durationMin) return;
        const start = new Date(day);
        start.setHours(0, 0, 0, 0);
        start.setMinutes(slot.startMin);
        if (start.getTime() <= now.getTime()) return;
        if (rows.some((row) => row.startMin === slot.startMin)) return;
        rows.push({
          startMin: slot.startMin,
          period: start.getHours() < 12 ? "morning" : "evening",
          label: `${clock(slot.startMin)} - ${clock(slot.startMin + durationMin)}` });
      });
    });
    return rows.sort((a, b) => a.startMin - b.startMin);
  }, [pack, day, durationMin]);

  const visible = slots.filter((slot) => slot.period === period);
  const courts = useMemo(() => {
    if (startMin == null) return [];
    return (pack?.courts || []).filter((court) => freeMinutes(court, startMin) >= durationMin && (court.slots || []).some((slot) => slot.startMin === startMin && slot.available !== false));
  }, [pack, startMin, durationMin]);

  useEffect(() => {
    if (courts.length === 1 && courtName !== courts[0].name) setCourtName(courts[0].name);
  }, [courts, courtName]);

  const ink = colors.text;
  const muted = colors.textSecondary;
  const card = isDark ? colors.surface : "#FFFFFF";
  const line = colors.borderStrong || colors.border;

  const confirm = async () => {
    if (busy || startMin == null || !courtName) return;
    const session = await ensureCourtsAuth();
    const token = session?.accessToken;
    if (!token) {
      Alert.alert("Sign in", "Sign in to PlayFlash to reschedule this booking.");
      return;
    }
    setBusy(true);
    const openCheckout = (order) =>
      new Promise((resolve, reject) => {
        checkoutRef.current = { resolve, reject };
        setCheckout(order);
      });
    try {
      const result = await reschedulePlayBooking(token, booking.id, {
        date: isoDate(day),
        courtName,
        startMin,
        durationMin });
      let saved = result;
      if (result.paymentRequired) {
        heldRef.current = true;
        const payment = result.payment;
        if (!payment?.razorpayOrderId || !payment?.razorpayKeyId) {
          throw new Error("Payment gateway is not ready.");
        }
        let payload;
        try {
          payload = await openCheckout(payment);
        } catch (error) {
          const code = error?.code || "GATEWAY_ERROR";
          if (code !== "UPI_PENDING" && payment.razorpayOrderId) {
            await markPaymentFailed(token, {
              razorpay_order_id: payment.razorpayOrderId,
              reason: error?.message || "Payment cancelled",
              code }).catch(() => {});
          }
          if (code !== "UPI_PENDING") heldRef.current = false;
          throw error;
        }
        saved = await completePlayReschedule(token, booking.id, payload);
        heldRef.current = false;
      }
      const next = saved?.booking;
      if (!next?.ticket) throw new Error("The slot was not updated.");
      if (result.refundPending) {
        Alert.alert("Slot updated", "The new time is booked. The price difference refund is still processing.");
      }
      onDone(next);
    } catch (error) {
      if (error?.code !== "USER_CANCELLED" && error?.code !== "PAYMENT_CANCELLED") {
        Alert.alert("Could not reschedule", error?.message || "Try another slot.");
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={[styles.root, { backgroundColor: colors.bg, paddingTop: insets.top }]}>
      <View style={styles.topBar}>
        <Pressable onPress={close} hitSlop={12} style={styles.back}>
          <Ionicons name="chevron-back" size={26} color={ink} />
        </Pressable>
        <Text style={[styles.title, { color: ink }]}>Reschedule</Text>
        <View style={styles.back} />
      </View>
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: insets.bottom + 120 }}>
        <Text style={[styles.policy, { color: muted }]}>
          Same venue and sport. The new slot must be {original / 60} hour{original === 60 ? "" : "s"} or longer. You can do this once, until 2 hours before the current slot.
        </Text>
        <Text style={[styles.label, { color: muted }]}>Duration</Text>
        <View style={[styles.stepper, { backgroundColor: card, borderColor: line }]}>
          <Pressable
            onPress={() => {
              setDurationMin((current) => Math.max(original, current - 60));
              setStartMin(null);
              setCourtName("");
            }}
            style={styles.stepBtn}
          >
            <Ionicons name="remove" size={18} color={ink} />
          </Pressable>
          <Text style={[styles.stepValue, { color: ink }]}>{durationMin / 60} hr</Text>
          <Pressable
            onPress={() => {
              setDurationMin((current) => Math.min(maxDuration, current + 60));
              setStartMin(null);
              setCourtName("");
            }}
            style={styles.stepBtn}
          >
            <Ionicons name="add" size={18} color={ink} />
          </Pressable>
        </View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.days}>
          {days.map((item) => {
            const on = isoDate(item) === isoDate(day);
            return (
              <Pressable
                key={isoDate(item)}
                onPress={() => {
                  setDay(item);
                  setStartMin(null);
                  setCourtName("");
                }}
                style={[styles.day, { backgroundColor: on ? PINK : card, borderColor: on ? PINK : line }]}
              >
                <Text style={[styles.dayWeek, { color: on ? "#FFFFFF" : muted }]}>{WEEK[item.getDay()]}</Text>
                <Text style={[styles.dayNum, { color: on ? "#FFFFFF" : ink }]}>{item.getDate()}</Text>
              </Pressable>
            );
          })}
        </ScrollView>
        <View style={styles.periods}>
          {["morning", "evening"].map((item) => (
            <Pressable key={item} onPress={() => setPeriod(item)} style={[styles.period, { borderColor: period === item ? PINK : line }]}>
              <Text style={{ color: period === item ? PINK : muted }}>
                {item === "morning" ? "Morning" : "Evening"}
              </Text>
            </Pressable>
          ))}
        </View>
        {loading ? <ActivityIndicator color={PINK} style={{ marginTop: 24 }} /> : null}
        {!loading && visible.length === 0 ? (
          <Text style={[styles.empty, { color: muted }]}>No open slots for this duration.</Text>
        ) : null}
        <View style={styles.slotWrap}>
          {visible.map((slot) => {
            const on = startMin === slot.startMin;
            return (
              <Pressable
                key={slot.startMin}
                onPress={() => {
                  setStartMin(slot.startMin);
                  setCourtName("");
                }}
                style={[styles.slot, { backgroundColor: on ? PINK : card, borderColor: on ? PINK : line }]}
              >
                <Text style={{ color: on ? "#FFFFFF" : ink }}>{slot.label}</Text>
              </Pressable>
            );
          })}
        </View>
        {courts.length ? (
          <>
            <Text style={[styles.label, { color: muted }]}>Court</Text>
            <View style={styles.slotWrap}>
              {courts.map((court) => {
                const on = courtName === court.name;
                return (
                  <Pressable
                    key={court.name}
                    onPress={() => setCourtName(court.name)}
                    style={[styles.slot, { backgroundColor: on ? PINK : card, borderColor: on ? PINK : line }]}
                  >
                    <Text style={{ color: on ? "#FFFFFF" : ink }}>{court.name}</Text>
                  </Pressable>
                );
              })}
            </View>
          </>
        ) : null}
      </ScrollView>
      <View style={[styles.footer, { backgroundColor: card, borderTopColor: line, paddingBottom: Math.max(insets.bottom, 12) }]}>
        <View style={{ flex: 1 }}>
          <Text style={[styles.footerMeta, { color: muted }]}>
            {clock(booking.startMin)} to {startMin == null ? "pick a slot" : clock(startMin)}
          </Text>
          <Text style={[styles.footerPrice, { color: ink }]}>
            {delta > 0 ? `${rupee(delta)} due now` : delta < 0 ? `${rupee(Math.abs(delta))} refund` : "No price change"}
          </Text>
        </View>
        <Pressable
          disabled={!courtName || busy}
          onPress={confirm}
          style={[styles.confirm, { opacity: !courtName || busy ? 0.45 : 1 }]}
        >
          {busy ? <ActivityIndicator color="#FFFFFF" /> : <Text style={styles.confirmText}>Confirm</Text>}
        </Pressable>
      </View>
      {checkout ? (
        <RazorpayCheckoutModal
          visible
          order={checkout}
          prefill={{
            contact: user?.phone || user?.phoneDisplay || "",
            email: user?.email || "",
            name: user?.displayName || "" }}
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
            const error = new Error(payload?.message || "Payment cancelled");
            error.code = payload?.code || "USER_CANCELLED";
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
    </View>
  );
}

const styles = StyleSheet.create({
  root: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0, zIndex: 50 },
  topBar: { flexDirection: "row", alignItems: "center", paddingHorizontal: 8, minHeight: 52 },
  back: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  title: { flex: 1, textAlign: "center", fontSize: 18 },
  policy: {  lineHeight: 20, marginBottom: 16 },
  label: {  fontSize: 13, marginBottom: 8 },
  stepper: { flexDirection: "row", alignItems: "center", alignSelf: "flex-start", borderWidth: 1, borderRadius: 14, marginBottom: 16 },
  stepBtn: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  stepValue: { minWidth: 54, textAlign: "center" },
  days: { gap: 8, paddingBottom: 14 },
  day: { width: 58, borderWidth: 1, borderRadius: 14, alignItems: "center", paddingVertical: 8 },
  dayWeek: {  fontSize: 12 },
  dayNum: {  fontSize: 16, marginTop: 2 },
  periods: { flexDirection: "row", gap: 8, marginBottom: 12 },
  period: { borderWidth: 1, borderRadius: 999, paddingHorizontal: 14, paddingVertical: 8 },
  empty: {  marginVertical: 12 },
  slotWrap: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginBottom: 16 },
  slot: { borderWidth: 1, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10 },
  footer: { position: "absolute", left: 0, right: 0, bottom: 0, borderTopWidth: 1, flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16, paddingTop: 12 },
  footerMeta: {  fontSize: 12 },
  footerPrice: {  fontSize: 16, marginTop: 2 },
  confirm: { backgroundColor: PINK, borderRadius: 14, minWidth: 120, minHeight: 48, alignItems: "center", justifyContent: "center", paddingHorizontal: 18 },
  confirmText: { color: "#FFFFFF" },
});
