import { Ionicons } from "@expo/vector-icons";
import { useEffect, useState } from "react";
import { Image, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import ApplyCouponRow from "./ApplyCouponRow";
import Text from "./PlayText";
import VenueInfoSheet from "./VenueInfoSheet";
import { useAuth } from "./useCourtsAuth";
import { useHomeTheme } from "./usePlayTheme";

const PITCH_PRICE = 1750;
const HOLD_SECONDS = 5 * 60;
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

const THINGS = [
  "Astro-turf shoes are recommended",
  "Arrive 5 mins early to avoid losing playtime",
  "Game ends if your booked time or allotted balls are completed – whichever occurs first",
];

function money(amount) {
  const rounded = Math.round(amount * 100) / 100;
  return Number.isInteger(rounded) ? `₹${rounded}` : `₹${rounded.toFixed(2)}`;
}

function formatHold(seconds) {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

function bookingDate(day, now) {
  const label =
    day.toDateString() === now.toDateString()
      ? "Today"
      : ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][day.getDay()];
  return `${label}, ${day.getDate()} ${MONTHS[day.getMonth()]}`;
}

export default function VenueReviewScreen({ venue, sport, day, slotLabel, pitches, onClose, onBooked }) {
  const insets = useSafeAreaInsets();
  const { colors, isDark } = useHomeTheme();
  const { user, accessToken } = useAuth();
  const [secondsLeft, setSecondsLeft] = useState(HOLD_SECONDS);
  const [paying, setPaying] = useState(false);
  const [sheet, setSheet] = useState(null);
  const [coupon, setCoupon] = useState(null);

  useEffect(() => {
    const timer = setInterval(() => {
      setSecondsLeft((current) => (current > 0 ? current - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  const orderAmount = pitches.reduce((sum, pitch) => sum + (Number(pitch.amount) || PITCH_PRICE), 0);
  const convenienceEach = Math.max(0, Number(venue.convenienceFeePaise) || 0) / 100;
  const convenience = convenienceEach * pitches.length;
  const discount = coupon?.discountPaise ? coupon.discountPaise / 100 : 0;
  const total = Math.max(0, orderAmount + convenience - discount);
  const name = user?.displayName && !user?.isDefaultName ? user.displayName : "Guest";
  const phone = user?.phoneDisplay || user?.phone || "";
  const cardBg = isDark ? "#16161C" : "#FFFFFF";
  const line = colors.border;

  return (
    <View style={[styles.root, { backgroundColor: colors.bg }]}>
      <View style={[styles.header, { paddingTop: insets.top }]}>
        <Pressable onPress={onClose} hitSlop={10} style={styles.backBtn}>
          <Ionicons name="chevron-back" size={24} color={colors.text} />
        </Pressable>
        <View style={styles.headerText}>
          <Text style={[styles.title, { color: colors.text }]}>Review Booking</Text>
          <Text style={styles.hold}>
            Complete your booking in {formatHold(secondsLeft)} min
          </Text>
        </View>
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingBottom: insets.bottom + 96, paddingHorizontal: 16 }}
      >
        <View style={styles.venueRow}>
          <Image source={venue.image} style={styles.venueImage} />
          <View style={styles.venueCopy}>
            <Text style={[styles.sport, { color: colors.text }]}>{sport}</Text>
            <Text style={[styles.venueName, { color: colors.textSecondary }]}>{venue.name}</Text>
          </View>
        </View>

        <View style={[styles.card, { backgroundColor: cardBg, borderColor: line }]}>
          <Text style={[styles.when, { color: colors.text }]}>
            {bookingDate(day, new Date())} | {slotLabel}
          </Text>
          {pitches.map((pitch) => (
            <View key={pitch.id} style={styles.pitchLine}>
              <View style={styles.pitchCopy}>
                <Text style={[styles.pitchName, { color: colors.text }]}>{pitch.name}</Text>
                <Text style={[styles.pitchMeta, { color: colors.textSecondary }]}>{pitch.meta}</Text>
              </View>
              <Text style={[styles.pitchPrice, { color: colors.text }]}>
                {money(Number(pitch.amount) || PITCH_PRICE)}
              </Text>
            </View>
          ))}
          <Text style={styles.rain}>
            {pitches.length > 1
              ? "Selected pitches are not covered for rain"
              : "Selected pitch is not covered for rain"}
          </Text>
        </View>

        <View style={[styles.card, styles.blockGap, { backgroundColor: cardBg, borderColor: line }]}>
          <View style={styles.knowHead}>
            <Ionicons name="information-circle-outline" size={18} color={colors.text} />
            <Text style={[styles.knowTitle, { color: colors.text }]}>Things to know</Text>
          </View>
          {THINGS.map((item) => (
            <View key={item} style={styles.bulletRow}>
              <Text style={[styles.bullet, { color: colors.textSecondary }]}>•</Text>
              <Text style={[styles.bulletText, { color: colors.textSecondary }]}>{item}</Text>
            </View>
          ))}
        </View>

        <ApplyCouponRow
          token={accessToken}
          dark={isDark}
          vertical="play"
          basePaise={Math.max(0, Math.round(orderAmount * 100))}
          value={coupon}
          onChange={setCoupon}
          style={styles.blockGap}
        />

        <Text style={[styles.section, { color: colors.text }]}>Payment Summary</Text>
        <View style={[styles.card, { backgroundColor: cardBg, borderColor: line }]}>
          <SummaryRow label="Court price" value={money(orderAmount)} colors={colors} />
          <SummaryRow
            label={pitches.length > 1 ? `PlayFlash convenience fee × ${pitches.length}` : "PlayFlash convenience fee"}
            value={money(convenience)}
            colors={colors}
          />
          {discount > 0 ? (
            <SummaryRow
              label={`Coupon (${coupon.code})`}
              value={`-${money(discount)}`}
              colors={colors}
            />
          ) : null}
          <SummaryRow label="Total" value={money(total)} colors={colors} bold />
        </View>

        <Text style={[styles.section, { color: colors.text }]}>Your Details</Text>
        <View style={[styles.card, styles.details, { backgroundColor: cardBg, borderColor: line }]}>
          <Ionicons name="person-outline" size={18} color={colors.textSecondary} />
          <View>
            <Text style={[styles.detailName, { color: colors.text }]}>{name}</Text>
            {phone ? (
              <Text style={[styles.detailPhone, { color: colors.textSecondary }]}>{phone}</Text>
            ) : null}
          </View>
        </View>

        <Text style={[styles.section, { color: colors.text }]}>More</Text>
        <View style={[styles.card, { backgroundColor: cardBg, borderColor: line, paddingVertical: 4 }]}>
          <PolicyRow
            icon="cash-outline"
            title="Cancellation policy"
            colors={colors}
            onPress={() => setSheet("cancel")}
          />
          <PolicyRow
            icon="calendar-outline"
            title="Reschedule policy"
            colors={colors}
            onPress={() => setSheet("reschedule")}
          />
          <PolicyRow
            icon="help-circle-outline"
            title="Frequently asked questions"
            colors={colors}
            onPress={() => setSheet("faq")}
          />
        </View>
      </ScrollView>

      <View style={[styles.footer, { paddingBottom: Math.max(insets.bottom, 12), backgroundColor: colors.bg }]}>
        <Pressable
          style={[styles.payBtn, { backgroundColor: colors.cta }]}
          className="active:opacity-90"
          disabled={paying}
          onPress={async () => {
            if (!onBooked) return;
            setPaying(true);
            try {
              await onBooked(coupon?.code || null);
            } finally {
              setPaying(false);
            }
          }}
        >
          <Text style={[styles.payText, { color: colors.ctaText }]}>
            {paying ? "Booking…" : "Add Payment Method"}
          </Text>
          <Ionicons name="chevron-forward" size={18} color={colors.ctaText} />
        </Pressable>
      </View>
      <VenueInfoSheet type={sheet} onClose={() => setSheet(null)} />
    </View>
  );
}

function SummaryRow({ label, value, colors, bold }) {
  return (
    <View style={styles.summaryRow}>
      <Text
        style={[
          styles.summaryLabel,
          { color: colors.text},
        ]}
      >
        {label}
      </Text>
      <Text
        style={[
          styles.summaryValue,
          { color: colors.text},
        ]}
      >
        {value}
      </Text>
    </View>
  );
}

function PolicyRow({ icon, title, colors, onPress }) {
  return (
    <Pressable onPress={onPress} style={styles.policyRow} className="active:opacity-80">
      <Ionicons name={icon} size={18} color={colors.textSecondary} />
      <View style={styles.policyCopy}>
        <Text style={[styles.policyTitle, { color: colors.text }]}>{title}</Text>
      </View>
      <Ionicons name="chevron-forward" size={16} color={colors.textMuted} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  root: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 40 },
  header: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 8,
    paddingBottom: 8 },
  backBtn: {
    width: 40,
    height: 40,
    alignItems: "center",
    justifyContent: "center" },
  headerText: {
    flex: 1 },
  title: {
    fontSize: 18 },
  hold: {
    marginTop: 2,
    color: "#16A34A",
    fontSize: 13 },
  venueRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    marginTop: 8,
    marginBottom: 16 },
  venueImage: {
    width: 56,
    height: 56,
    borderRadius: 12 },
  venueCopy: {
    flex: 1 },
  sport: {
    fontSize: 16 },
  venueName: {
    marginTop: 2,
    fontSize: 13 },
  card: {
    borderWidth: 1,
    borderRadius: 16,
    paddingHorizontal: 14,
    paddingVertical: 14 },
  blockGap: {
    marginTop: 14 },
  when: {
    fontSize: 15,
    marginBottom: 14 },
  pitchLine: {
    flexDirection: "row",
    alignItems: "flex-start",
    marginBottom: 12,
    gap: 12 },
  pitchCopy: {
    flex: 1 },
  pitchName: {
    fontSize: 15 },
  pitchMeta: {
    marginTop: 2,
    fontSize: 12 },
  pitchPrice: {
    fontSize: 15 },
  rain: {
    textAlign: "center",
    color: "#C4B46A",
    fontSize: 13,
    marginTop: 4 },
  knowHead: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginBottom: 10 },
  knowTitle: {
    fontSize: 16 },
  bulletRow: {
    flexDirection: "row",
    gap: 8,
    marginTop: 6 },
  bullet: {
    fontSize: 14,
    lineHeight: 20 },
  bulletText: {
    flex: 1,
    fontSize: 14,
    lineHeight: 20 },
  section: {
    marginTop: 22,
    marginBottom: 10,
    fontSize: 18 },
  summaryRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingVertical: 8,
    gap: 12 },
  summaryLabel: {
    flex: 1,
    fontSize: 14 },
  summaryValue: {
    fontSize: 14 },
  details: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12 },
  detailName: {
    fontSize: 15 },
  detailPhone: {
    marginTop: 2,
    fontSize: 13 },
  policyRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingVertical: 12 },
  policyCopy: {
    flex: 1 },
  policyTitle: {
    fontSize: 14 },
  policyBody: {
    marginTop: 4,
    fontSize: 13,
    lineHeight: 18 },
  footer: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: 16,
    paddingTop: 10 },
  payBtn: {
    borderRadius: 16,
    paddingVertical: 16,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6 },
  payText: {
    fontSize: 16 } });
