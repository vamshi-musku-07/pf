import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { useState } from "react";
import { ActivityIndicator, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { fonts } from "@/constants/typography";
import { emitAIRefresh } from "@/lib/aiEvents";
import { planOpenTarget } from "@/lib/flashAIActions";
import {
  cancelFlashAIPlanAPI,
  confirmFlashAIPlanAPI,
  flashAIPlanErrorMessage,
  getFlashAIPlanAPI,
  retryFlashAIPlanAPI,
} from "@/services/FlashAIApi";

const LIGHT = { card: "#FFFFFF", text: "#111111", muted: "#7A7A75", border: "#E4E4DF", accent: "#111111", onAccent: "#FFFFFF" };

const STEP_ICON = {
  pending: { name: "ellipse-outline", color: "#A3A3A3" },
  running: { name: "sync-outline", color: "#2563EB" },
  done: { name: "checkmark-circle", color: "#16A34A" },
  failed: { name: "alert-circle", color: "#DC2626" },
};

const STATUS_TEXT = {
  completed: "Done",
  failed: "Stopped",
  cancelled: "Cancelled",
  expired: "Expired",
  running: "Working…",
};

/**
 * Confirmation card for a Flash AI plan. Nothing changes until the user taps Confirm; the
 * card sends back the argsHash of exactly what it shows.
 */
export default function FlashAIPlanCard({ plan, onChange, colors = LIGHT, canSayYes = false }) {
  const router = useRouter();
  const [busy, setBusy] = useState(null);
  const [error, setError] = useState(null);
  const c = { ...LIGHT, ...colors };

  if (!plan) return null;

  const apply = (next) => {
    if (!next) return;
    onChange?.(next);
    if (next.refresh?.length) emitAIRefresh(next.refresh);
  };

  const act = async (kind) => {
    if (busy) return;
    setBusy(kind);
    setError(null);
    try {
      if (kind === "confirm") apply(await confirmFlashAIPlanAPI(plan.planId, plan.argsHash));
      else if (kind === "retry") apply(await retryFlashAIPlanAPI(plan.planId, plan.argsHash));
      else apply(await cancelFlashAIPlanAPI(plan.planId));
    } catch (err) {
      setError(flashAIPlanErrorMessage(err));
      const latest = await getFlashAIPlanAPI(plan.planId).catch(() => null);
      if (latest) apply(latest);
    } finally {
      setBusy(null);
    }
  };

  const pending = plan.status === "pending";
  const failed = plan.status === "failed";
  const uncertain = plan.steps?.some((s) => s.uncertain);
  const open = planOpenTarget(plan);

  return (
    <View style={[styles.card, { backgroundColor: c.card, borderColor: c.border }]}>
      <View style={styles.headRow}>
        <Ionicons name={pending ? "shield-checkmark-outline" : "flash-outline"} size={15} color={c.muted} />
        <Text style={[styles.head, { color: c.muted }]}>
          {pending
            ? plan.confirmation === "tap"
              ? "Needs your tap to confirm"
              : canSayYes
                ? "Tap Confirm or say yes"
                : "Confirm to go ahead"
            : STATUS_TEXT[plan.status] || plan.status}
        </Text>
      </View>

      {(plan.steps || []).map((s) => {
        const icon = STEP_ICON[s.status] || STEP_ICON.pending;
        return (
          <View key={s.index} style={styles.step}>
            <Ionicons name={pending ? "chevron-forward-circle-outline" : icon.name} size={16} color={pending ? c.muted : icon.color} />
            <View style={{ flex: 1 }}>
              <Text style={[styles.stepTitle, { color: c.text }]}>{s.title}</Text>
              {s.detail ? <Text style={[styles.stepDetail, { color: c.muted }]}>{s.detail}</Text> : null}
              {s.error ? <Text style={styles.stepError}>{s.error}</Text> : null}
            </View>
            {s.risk === "R3" && pending ? <Ionicons name="hand-left-outline" size={13} color={c.muted} /> : null}
          </View>
        );
      })}

      {uncertain ? (
        <Text style={[styles.warn, { color: c.muted }]}>
          The last step may have gone through. Check the app before retrying.
        </Text>
      ) : null}
      {error ? <Text style={styles.stepError}>{error}</Text> : null}

      {pending || failed || open ? (
        <View style={styles.actions}>
          {pending ? (
            <>
              <TouchableOpacity
                onPress={() => act("cancel")}
                disabled={Boolean(busy)}
                style={[styles.btn, { borderColor: c.border }]}
                accessibilityRole="button"
              >
                {busy === "cancel" ? <ActivityIndicator size="small" color={c.text} /> : <Text style={[styles.btnText, { color: c.text }]}>Cancel</Text>}
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => act("confirm")}
                disabled={Boolean(busy)}
                style={[styles.btn, { backgroundColor: c.accent, borderColor: c.accent }]}
                accessibilityRole="button"
                accessibilityLabel={`Confirm: ${plan.title}`}
              >
                {busy === "confirm" ? (
                  <ActivityIndicator size="small" color={c.onAccent} />
                ) : (
                  <Text style={[styles.btnText, { color: c.onAccent }]}>Confirm</Text>
                )}
              </TouchableOpacity>
            </>
          ) : null}
          {failed ? (
            <TouchableOpacity
              onPress={() => act("retry")}
              disabled={Boolean(busy)}
              style={[styles.btn, { borderColor: c.border }]}
              accessibilityRole="button"
            >
              {busy === "retry" ? <ActivityIndicator size="small" color={c.text} /> : <Text style={[styles.btnText, { color: c.text }]}>Retry</Text>}
            </TouchableOpacity>
          ) : null}
          {open ? (
            <TouchableOpacity
              onPress={() => router.navigate(open.target)}
              style={[styles.btn, { borderColor: c.border }]}
              accessibilityRole="button"
            >
              <Text style={[styles.btnText, { color: c.text }]}>{open.label}</Text>
            </TouchableOpacity>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderWidth: 1,
    borderRadius: 18,
    padding: 14,
    marginTop: 10,
    gap: 10,
  },
  headRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  head: {
    fontSize: 12,
    fontFamily: fonts.semiBold,
  },
  step: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 8,
  },
  stepTitle: {
    fontSize: 14,
    lineHeight: 19,
    fontFamily: fonts.semiBold,
  },
  stepDetail: {
    fontSize: 12,
    lineHeight: 17,
    marginTop: 2,
    fontFamily: fonts.medium,
  },
  stepError: {
    color: "#DC2626",
    fontSize: 12,
    lineHeight: 17,
    marginTop: 2,
    fontFamily: fonts.medium,
  },
  warn: {
    fontSize: 12,
    lineHeight: 17,
    fontFamily: fonts.medium,
  },
  actions: {
    flexDirection: "row",
    justifyContent: "flex-end",
    gap: 8,
    marginTop: 2,
  },
  btn: {
    minWidth: 88,
    height: 38,
    paddingHorizontal: 14,
    borderRadius: 19,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  btnText: {
    fontSize: 14,
    fontFamily: fonts.semiBold,
  },
});
