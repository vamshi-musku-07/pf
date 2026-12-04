import { Ionicons } from "@expo/vector-icons";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Modal,
  Pressable,
  StyleSheet,
  TextInput,
  View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Text from "./PlayText";
import { fetchMyCoupons, quoteCoupon } from "./courtsApi";

const PINK = "#FF005B";

function rupees(paise) {
  return `₹${Math.round((Number(paise) || 0) / 100).toLocaleString("en-IN")}`;
}

/** Friendly copy for the coupon error codes the backend returns. */
function messageFor(error) {
  switch (error?.code) {
    case "COUPON_EXPIRED":
      return "This coupon has expired.";
    case "COUPON_MIN_ORDER": {
      const min = error?.details?.minOrderPaise;
      return min ? `Spend at least ${rupees(min)} to use this coupon.` : "Your order is too small for this coupon.";
    }
    case "COUPON_IN_USE":
      return "This coupon is already being used.";
    case "COUPON_NOT_STACKABLE":
      return "Remove the other offer to use a PlayFlash coupon.";
    case "COUPON_NOT_FOUND":
      return "That coupon isn't available.";
    case "COUPON_NOT_APPLICABLE":
      return "This coupon can't be used on this booking.";
    default:
      return error?.message || "This coupon can't be applied.";
  }
}

/** Local best-effort saving preview; the server computes the binding amount. */
function previewSaving(coupon, basePaise) {
  const base = Math.max(0, Math.round(Number(basePaise) || 0));
  if (base < (coupon.minOrderPaise || 0)) {
    return { ok: false, shortfallPaise: (coupon.minOrderPaise || 0) - base };
  }
  let discount = Math.floor((base * coupon.percentOff) / 100);
  discount = Math.min(discount, coupon.maxDiscountPaise || discount);
  discount = Math.min(discount, base - 100);
  return { ok: discount > 0, discountPaise: Math.max(0, discount) };
}

/**
 * Apply-a-coupon row + picker sheet. Self-contained: fetches the user's active
 * coupons, previews the saving, validates the pick against the server, and
 * reports the applied coupon back through `onChange`.
 *
 * value: { code, discountPaise, percentOff } | null
 */
export default function ApplyCouponRow({
  token,
  dark = false,
  vertical,
  basePaise,
  ownCouponApplied = false,
  value,
  onChange,
  style }) {
  const insets = useSafeAreaInsets();
  const [open, setOpen] = useState(false);
  const [coupons, setCoupons] = useState([]);
  const [loading, setLoading] = useState(false);
  const [manual, setManual] = useState("");
  const [applyingCode, setApplyingCode] = useState("");
  const [error, setError] = useState("");

  const loadCoupons = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    try {
      const { active } = await fetchMyCoupons(token);
      setCoupons((active || []).filter((coupon) => coupon.scratched));
    } catch {
      setCoupons([]);
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    if (open) {
      setError("");
      setManual("");
      loadCoupons();
    }
  }, [open, loadCoupons]);

  const apply = useCallback(
    async (code) => {
      const trimmed = String(code || "").trim().toUpperCase();
      if (!trimmed) return;
      if (ownCouponApplied) {
        setError("Remove the other offer to use a PlayFlash coupon.");
        return;
      }
      setApplyingCode(trimmed);
      setError("");
      try {
        const res = await quoteCoupon(token, {
          code: trimmed,
          vertical,
          basePaise,
          ownCouponApplied });
        onChange?.({
          code: trimmed,
          discountPaise: res.discountPaise,
          percentOff: res.coupon?.percentOff });
        setOpen(false);
      } catch (err) {
        setError(messageFor(err));
      } finally {
        setApplyingCode("");
      }
    },
    [token, vertical, basePaise, ownCouponApplied, onChange]
  );

  // Listed coupons already carry their terms, so show the saving at once and
  // confirm with the server in the background; roll back if it disagrees.
  const applyListed = useCallback(
    async (coupon, preview) => {
      if (ownCouponApplied) {
        setError("Remove the other offer to use a PlayFlash coupon.");
        return;
      }
      const code = String(coupon.code || "").trim().toUpperCase();
      onChange?.({ code, discountPaise: preview.discountPaise, percentOff: coupon.percentOff });
      setOpen(false);
      try {
        const res = await quoteCoupon(token, { code, vertical, basePaise, ownCouponApplied });
        if (res.discountPaise !== preview.discountPaise) {
          onChange?.({ code, discountPaise: res.discountPaise, percentOff: res.coupon?.percentOff });
        }
      } catch (err) {
        onChange?.(null);
        Alert.alert("Coupon removed", messageFor(err));
      }
    },
    [token, vertical, basePaise, ownCouponApplied, onChange]
  );

  const remove = useCallback(() => onChange?.(null), [onChange]);

  // The order total changed (e.g. food added) — refresh the applied discount.
  const quotedBaseRef = useRef(basePaise);
  const appliedCode = value?.code || "";
  useEffect(() => {
    if (!appliedCode) {
      quotedBaseRef.current = basePaise;
      return undefined;
    }
    if (quotedBaseRef.current === basePaise) return undefined;
    let cancelled = false;
    const timer = setTimeout(async () => {
      try {
        const res = await quoteCoupon(token, { code: appliedCode, vertical, basePaise, ownCouponApplied });
        if (cancelled) return;
        quotedBaseRef.current = basePaise;
        onChange?.({ code: appliedCode, discountPaise: res.discountPaise, percentOff: res.coupon?.percentOff });
      } catch (err) {
        if (cancelled) return;
        quotedBaseRef.current = basePaise;
        onChange?.(null);
        Alert.alert("Coupon removed", messageFor(err));
      }
    }, 400);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [appliedCode, basePaise, token, vertical, ownCouponApplied, onChange]);

  const rows = useMemo(
    () =>
      coupons.map((coupon) => ({
        coupon,
        preview: previewSaving(coupon, basePaise) })),
    [coupons, basePaise]
  );

  if (value?.code) {
    return (
      <View style={[styles.appliedRow, dark && styles.appliedRowDark, style]}>
        <Ionicons name="pricetag" size={16} color={PINK} />
        <View style={styles.appliedCopy}>
          <Text style={[styles.appliedCode, dark && styles.textLight]} numberOfLines={1}>
            {value.code}
          </Text>
          <Text style={styles.appliedSave}>You save {rupees(value.discountPaise)}</Text>
        </View>
        <Pressable onPress={remove} hitSlop={10} accessibilityRole="button" accessibilityLabel="Remove coupon">
          <Text style={styles.removeText}>Remove</Text>
        </Pressable>
      </View>
    );
  }

  return (
    <>
      <Pressable
        onPress={() => setOpen(true)}
        style={[styles.row, dark && styles.rowDark, style]}
        accessibilityRole="button"
        accessibilityLabel="Apply a coupon"
      >
        <Ionicons name="pricetag-outline" size={18} color={PINK} />
        <Text style={[styles.rowLabel, dark && styles.textLight]}>Apply a coupon</Text>
        <Ionicons name="chevron-forward" size={18} color={dark ? "#A1A1AA" : "#9CA3AF"} />
      </Pressable>

      <Modal visible={open} transparent animationType="slide" onRequestClose={() => setOpen(false)}>
        <Pressable style={styles.backdrop} onPress={() => setOpen(false)} />
        <View
          style={[
            styles.sheet,
            dark && styles.sheetDark,
            { paddingBottom: insets.bottom + 16 },
          ]}
        >
          <View style={styles.sheetHead}>
            <Text style={[styles.sheetTitle, dark && styles.textLight]}>Coupons</Text>
            <Pressable onPress={() => setOpen(false)} hitSlop={10}>
              <Ionicons name="close" size={22} color={dark ? "#E4E4E7" : "#111827"} />
            </Pressable>
          </View>

          <View style={[styles.manualRow, dark && styles.manualRowDark]}>
            <TextInput
              value={manual}
              onChangeText={(t) => setManual(t.toUpperCase())}
              placeholder="Enter code"
              placeholderTextColor={dark ? "#71717A" : "#9CA3AF"}
              autoCapitalize="characters"
              autoCorrect={false}
              style={[styles.manualInput, dark && styles.textLight]}
            />
            <Pressable
              onPress={() => apply(manual)}
              disabled={!manual || Boolean(applyingCode)}
              style={[styles.manualBtn, (!manual || applyingCode) && styles.manualBtnMuted]}
            >
              {applyingCode && applyingCode === manual.trim().toUpperCase() ? (
                <ActivityIndicator size="small" color="#FFFFFF" />
              ) : (
                <Text style={styles.manualBtnText}>Apply</Text>
              )}
            </Pressable>
          </View>

          {error ? <Text style={styles.errorText}>{error}</Text> : null}

          {loading ? (
            <View style={styles.sheetState}>
              <ActivityIndicator color={PINK} />
            </View>
          ) : rows.length === 0 ? (
            <View style={styles.sheetState}>
              <Text style={[styles.emptyText, dark && styles.textMuted]}>
                No coupons to use yet.
              </Text>
            </View>
          ) : (
            <FlatList
              data={rows}
              keyExtractor={(item) => item.coupon.id}
              style={styles.list}
              keyboardShouldPersistTaps="handled"
              renderItem={({ item }) => {
                const { coupon, preview } = item;
                const usable = preview.ok;
                const busy = applyingCode === coupon.code;
                return (
                  <Pressable
                    onPress={() => usable && applyListed(coupon, preview)}
                    disabled={!usable || Boolean(applyingCode)}
                    style={[styles.couponItem, dark && styles.couponItemDark, !usable && styles.couponItemMuted]}
                  >
                    <View style={styles.couponTag}>
                      <Text style={styles.couponPct}>{coupon.percentOff}%</Text>
                      <Text style={styles.couponOff}>OFF</Text>
                    </View>
                    <View style={styles.couponBody}>
                      <Text style={[styles.couponCode, dark && styles.textLight]}>{coupon.code}</Text>
                      <Text style={[styles.couponMeta, dark && styles.textMuted]} numberOfLines={1}>
                        {usable
                          ? `You save ${rupees(preview.discountPaise)} · up to ${rupees(coupon.maxDiscountPaise)}`
                          : `Add ${rupees(preview.shortfallPaise)} more to use this`}
                      </Text>
                    </View>
                    {busy ? (
                      <ActivityIndicator size="small" color={PINK} />
                    ) : usable ? (
                      <Text style={styles.applyLink}>APPLY</Text>
                    ) : null}
                  </Pressable>
                );
              }}
            />
          )}
        </View>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingVertical: 14,
    paddingHorizontal: 14,
    borderRadius: 14,
    borderWidth: 1,
    borderStyle: "dashed",
    borderColor: "rgba(255,0,91,0.4)",
    backgroundColor: "rgba(255,0,91,0.04)" },
  rowDark: {
    backgroundColor: "rgba(255,0,91,0.08)",
    borderColor: "rgba(255,0,91,0.5)" },
  rowLabel: {
    flex: 1,
    fontSize: 15,
    color: "#111827" },
  appliedRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "rgba(22,163,74,0.35)",
    backgroundColor: "rgba(22,163,74,0.08)" },
  appliedRowDark: {
    backgroundColor: "rgba(22,163,74,0.12)" },
  appliedCopy: { flex: 1 },
  appliedCode: {
    fontSize: 15,
    color: "#111827",
    letterSpacing: 0.4 },
  appliedSave: {
    marginTop: 1,
    fontSize: 12,
    color: "#15803D" },
  removeText: {
    fontSize: 13,
    color: PINK },
  backdrop: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "rgba(0,0,0,0.5)" },
  sheet: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: "#FFFFFF",
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingHorizontal: 18,
    paddingTop: 16,
    maxHeight: "72%" },
  sheetDark: {
    backgroundColor: "#16161E" },
  sheetHead: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 14 },
  sheetTitle: {
    fontSize: 18,
    color: "#111827" },
  manualRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#E5E7EB",
    paddingLeft: 14,
    paddingRight: 6,
    paddingVertical: 6,
    marginBottom: 12 },
  manualRowDark: {
    borderColor: "rgba(255,255,255,0.12)" },
  manualInput: {
    flex: 1,
    fontSize: 15,
    color: "#111827",
    letterSpacing: 0.6,
    paddingVertical: 6 },
  manualBtn: {
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: 10,
    backgroundColor: PINK,
    minWidth: 76,
    alignItems: "center" },
  manualBtnMuted: {
    backgroundColor: "#D1D5DB" },
  manualBtnText: {
    color: "#FFFFFF",
    fontSize: 14 },
  errorText: {
    color: "#EF4444",
    fontSize: 13,
    marginBottom: 10 },
  list: {
    marginTop: 2 },
  sheetState: {
    paddingVertical: 36,
    alignItems: "center" },
  emptyText: {
    fontSize: 14,
    color: "#6B7280" },
  couponItem: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingVertical: 14,
    paddingHorizontal: 12,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#EEEEF0",
    marginBottom: 10 },
  couponItemDark: {
    borderColor: "rgba(255,255,255,0.08)" },
  couponItemMuted: {
    opacity: 0.55 },
  couponTag: {
    width: 52,
    height: 52,
    borderRadius: 12,
    backgroundColor: "rgba(255,0,91,0.1)",
    alignItems: "center",
    justifyContent: "center" },
  couponPct: {
    fontSize: 16,
    color: PINK },
  couponOff: {
    fontSize: 10,
    color: PINK,
    letterSpacing: 1 },
  couponBody: { flex: 1 },
  couponCode: {
    fontSize: 15,
    color: "#111827",
    letterSpacing: 0.5 },
  couponMeta: {
    marginTop: 2,
    fontSize: 12,
    color: "#6B7280" },
  applyLink: {
    fontSize: 13,
    color: PINK },
  textLight: { color: "#F4F4F5" },
  textMuted: { color: "#A1A1AA" } });
