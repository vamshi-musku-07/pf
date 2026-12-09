import { Ionicons } from "@expo/vector-icons";
import { useEffect, useState } from "react";
import { Modal, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useHomeTheme } from "./usePlayTheme";
import Text, { FONT } from "./PlayText";

const CANCELLATION = [
  "You can cancel more than 2 hours before the slot start time for a full refund, including the convenience fee",
  "If you cancel from 1 hour up to 2 hours before the slot, you'll get a 50% refund, including the convenience fee",
  "Cancellations under 1 hour, after the slot has started, or after check-in are not eligible for a refund",
  "A booking you already rescheduled cannot be refunded if you cancel it",
  "If the turf owner cancels, the turf is unavailable, or the slot was double-booked, you get a full refund including the convenience fee",
  "If the venue closes for severe weather, your booking is cancelled with a full refund including the convenience fee",
  "A complaint that the turf did not match the listing is reviewed by support and is not an automatic refund",
  "You cannot cancel part of a booking – cancelling will cancel the entire booking",
];

const RESCHEDULE = [
  "You can reschedule your booking up to 2 hours before the slot start time.",
  "You can reschedule your booking once",
  "Rescheduling is allowed only within the same facility",
  "Rescheduling is allowed only for the same sport",
  "The new slot must be of the same or longer duration",
  "Any price difference will be charged or refunded accordingly",
  "Platform fees will be recalculated based on the updated slot price and charged or refunded accordingly",
  "Rescheduled bookings are non-refundable",
];

const FAQS = [
  {
    q: "Where can I see my bookings?",
    a: "Open the Tickets tab to see upcoming and past venue bookings." },
  {
    q: "What do I need to show at the venue?",
    a: "Show the booking confirmation on your phone. A photo ID may be asked at entry." },
  {
    q: "How do I know if my booking is confirmed?",
    a: "You will get a confirmation in the app as soon as payment succeeds." },
  {
    q: "How can I cancel a booking?",
    a: "Open the booking and choose Cancel. The refund follows the cancellation policy." },
  {
    q: "Why was my booking cancelled by the venue?",
    a: "The venue may cancel for maintenance or weather. You will be refunded in full." },
  {
    q: "How can I rent equipment with my venue booking?",
    a: "Equipment can be added at the venue if the facility offers it." },
  {
    q: "How do I get directions to the venue?",
    a: "Use Directions on the venue page to open maps." },
  {
    q: "Will the platform fee also be refunded if I cancel my booking?",
    a: "Platform fees are refunded when you cancel at least 12 hours before the slot." },
  {
    q: "What happens to the platform fee when I reschedule?",
    a: "The platform fee is recalculated for the new slot and charged or refunded." },
];

const TITLES = {
  cancel: "Cancellation Policy",
  reschedule: "Reschedule Policy",
  faq: "Frequently asked questions" };

export default function VenueInfoSheet({ type, onClose }) {
  const insets = useSafeAreaInsets();
  const { colors, isDark, icon } = useHomeTheme();
  const [openFaq, setOpenFaq] = useState(null);
  const visible = Boolean(type);

  useEffect(() => {
    if (!type) setOpenFaq(null);
  }, [type]);

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
      statusBarTranslucent
    >
      <View
        style={[
          styles.overlay,
          { backgroundColor: isDark ? "rgba(0,0,0,0.72)" : "rgba(0,0,0,0.55)" },
        ]}
      >
        <Pressable style={styles.dimTap} onPress={onClose} />
        <View
          style={[
            styles.sheet,
            {
              backgroundColor: colors.sheetElevated,
              paddingBottom: Math.max(insets.bottom, 20) },
          ]}
        >
          <View style={styles.head}>
            <Text style={[styles.title, { color: colors.text }]}>{TITLES[type] || ""}</Text>
            <Pressable onPress={onClose} hitSlop={12} style={styles.closeHit}>
              <Ionicons name="close" size={22} color={icon("#111827", "text")} />
            </Pressable>
          </View>

          <ScrollView
            showsVerticalScrollIndicator={false}
            contentContainerStyle={type === "faq" ? styles.faqList : styles.list}
          >
            {type === "cancel"
              ? CANCELLATION.map((item) => (
                  <Bullet key={item} text={item} color={isDark ? colors.textSecondary : "#374151"} />
                ))
              : null}
            {type === "reschedule"
              ? RESCHEDULE.map((item) => (
                  <Bullet key={item} text={item} color={isDark ? colors.textSecondary : "#374151"} />
                ))
              : null}
            {type === "faq"
              ? FAQS.map((item, index) => {
                  const open = openFaq === index;
                  return (
                    <Pressable
                      key={item.q}
                      onPress={() => setOpenFaq(open ? null : index)}
                      style={[
                        styles.faqRow,
                        index > 0 && {
                          borderTopColor: colors.border,
                          borderTopWidth: StyleSheet.hairlineWidth },
                      ]}
                    >
                      <View style={styles.faqTop}>
                        <Text style={[styles.faqQ, { color: colors.text }]}>{item.q}</Text>
                        <Ionicons
                          name={open ? "chevron-up" : "chevron-down"}
                          size={18}
                          color={colors.textSecondary}
                        />
                      </View>
                      {open ? (
                        <Text style={[styles.faqA, { color: colors.textSecondary }]}>{item.a}</Text>
                      ) : null}
                    </Pressable>
                  );
                })
              : null}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

function Bullet({ text, color }) {
  return (
    <View style={styles.bulletRow}>
      <Text style={[styles.diamond, { color }]}>◆</Text>
      <Text style={[styles.bulletText, { color }]}>{text}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    justifyContent: "flex-end" },
  dimTap: {
    ...StyleSheet.absoluteFillObject },
  sheet: {
    width: "100%",
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    paddingHorizontal: 20,
    paddingTop: 22,
    maxHeight: "82%" },
  head: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 16,
    gap: 12 },
  title: {
    flex: 1,
    fontSize: 22,
    fontFamily: FONT.heading,
    letterSpacing: 0.2 },
  closeHit: {
    padding: 4 },
  list: {
    paddingBottom: 8,
    gap: 16 },
  faqList: {
    paddingBottom: 8 },
  bulletRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 12 },
  diamond: {
    fontSize: 10,
    marginTop: 6 },
  bulletText: {
    flex: 1,
    fontSize: 15,
    lineHeight: 22 },
  faqRow: {
    paddingVertical: 16 },
  faqTop: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12 },
  faqQ: {
    flex: 1,
    fontSize: 16,
    lineHeight: 22 },
  faqA: {
    marginTop: 8,
    fontSize: 14,
    lineHeight: 20 } });
