import { Ionicons } from "@expo/vector-icons";
import { useState } from "react";
import { ActivityIndicator, StyleSheet, Text, TextInput, TouchableOpacity, View } from "react-native";
import { fonts } from "@/constants/typography";

const INK = "#111111";
const MUTED = "#6B6B6B";
const LINE = "#E7E7E2";
const GREEN = "#00B665";

/**
 * In-chat version of the team Home tab's "Post Team Requirement" sheet, pre-filled by Flash AI.
 * Nothing is posted until the user taps Post to Feed. `form.status` is kept on the chat message
 * (via onUpdate) so a posted or cancelled form stays that way when the screen reopens.
 *
 * onPost({ playersNeeded, note, makePublic }) → { ok, message, code }
 */
export default function FlashAIRequirementForm({ form, onPost, onUpdate }) {
  const [needed, setNeeded] = useState(String(form?.playersNeeded || ""));
  const [note, setNote] = useState(form?.note || "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [needsPublic, setNeedsPublic] = useState(false);

  if (!form) return null;
  const status = form.status || "editing";

  if (status !== "editing") {
    const posted = status === "posted";
    return (
      <View style={[styles.card, styles.doneCard]}>
        <Ionicons name={posted ? "checkmark-circle" : "close-circle"} size={18} color={posted ? GREEN : MUTED} />
        <Text style={styles.doneText}>
          {posted
            ? `Posted "Looking for ${form.playersNeeded} ${form.playersNeeded === 1 ? "player" : "players"}" for ${form.teamName || "your team"}`
            : "Requirement post cancelled"}
        </Text>
      </View>
    );
  }

  const count = parseInt(needed, 10);
  const valid = Number.isFinite(count) && count >= 1 && count <= 50;

  const step = (delta) => {
    const next = Math.min(50, Math.max(1, (Number.isFinite(count) ? count : 0) + delta));
    setNeeded(String(next));
  };

  const submit = async (makePublic = false) => {
    if (!valid || busy) return;
    setBusy(true);
    setError(null);
    try {
      const res = await onPost({ playersNeeded: count, note: note.trim(), makePublic });
      if (res?.ok) {
        onUpdate?.({ status: "posted", playersNeeded: count, note: note.trim() });
      } else {
        setNeedsPublic(res?.code === "PRIVATE");
        setError(res?.message || "Couldn't post. Please try again.");
      }
    } catch (err) {
      setError(err?.message || "Couldn't post. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={styles.card}>
      <Text style={styles.title}>Post Team Requirement</Text>
      <Text style={styles.subtitle}>
        Shared on the Posts feed so nearby players can request to join {form.teamName || "your team"}.
      </Text>

      <Text style={styles.label}>PLAYERS NEEDED</Text>
      <View style={styles.stepperRow}>
        <TouchableOpacity onPress={() => step(-1)} style={styles.stepBtn} disabled={busy} accessibilityLabel="Fewer players">
          <Ionicons name="remove" size={18} color={INK} />
        </TouchableOpacity>
        <TextInput
          value={needed}
          onChangeText={(v) => setNeeded(v.replace(/[^0-9]/g, "").slice(0, 2))}
          keyboardType="number-pad"
          maxLength={2}
          editable={!busy}
          style={styles.countInput}
          accessibilityLabel="Players needed"
        />
        <TouchableOpacity onPress={() => step(1)} style={styles.stepBtn} disabled={busy} accessibilityLabel="More players">
          <Ionicons name="add" size={18} color={INK} />
        </TouchableOpacity>
      </View>

      <Text style={styles.label}>DETAILS (OPTIONAL)</Text>
      <TextInput
        value={note}
        onChangeText={setNote}
        multiline
        maxLength={280}
        editable={!busy}
        placeholder="Positions needed, skill level, timings..."
        placeholderTextColor="#9CA3AF"
        style={styles.noteInput}
      />

      {error ? <Text style={styles.error}>{error}</Text> : null}

      <View style={styles.actions}>
        <TouchableOpacity
          onPress={() => onUpdate?.({ status: "cancelled" })}
          disabled={busy}
          style={[styles.btn, styles.cancelBtn]}
          accessibilityRole="button"
        >
          <Text style={styles.cancelText}>Cancel</Text>
        </TouchableOpacity>
        <TouchableOpacity
          onPress={() => submit(needsPublic)}
          disabled={busy || !valid}
          style={[styles.btn, styles.postBtn, (!valid || busy) && { opacity: 0.6 }]}
          accessibilityRole="button"
        >
          {busy ? (
            <ActivityIndicator color="#FFFFFF" />
          ) : (
            <Text style={styles.postText}>{needsPublic ? "Make public & post" : "Post to Feed"}</Text>
          )}
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    marginTop: 10,
    borderRadius: 16,
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: LINE,
    padding: 14,
    maxWidth: 360,
  },
  doneCard: { flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 12 },
  doneText: { flex: 1, color: INK, fontSize: 13, fontFamily: fonts.medium },
  title: { color: INK, fontSize: 16, fontFamily: fonts.bold },
  subtitle: { color: MUTED, fontSize: 12, fontFamily: fonts.regular, marginTop: 3 },
  label: { color: MUTED, fontSize: 10, letterSpacing: 0.6, fontFamily: fonts.semiBold, marginTop: 14, marginBottom: 6 },
  stepperRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  stepBtn: {
    width: 40,
    height: 40,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: LINE,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#F9FAFB",
  },
  countInput: {
    width: 64,
    height: 40,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: LINE,
    backgroundColor: "#F9FAFB",
    textAlign: "center",
    color: INK,
    fontSize: 16,
    fontFamily: fonts.bold,
  },
  noteInput: {
    minHeight: 72,
    maxHeight: 140,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: LINE,
    backgroundColor: "#F9FAFB",
    paddingHorizontal: 12,
    paddingVertical: 10,
    color: INK,
    fontSize: 14,
    fontFamily: fonts.regular,
    textAlignVertical: "top",
  },
  error: { color: "#B3261E", fontSize: 12, fontFamily: fonts.medium, marginTop: 10 },
  actions: { flexDirection: "row", gap: 10, marginTop: 14 },
  btn: { flex: 1, height: 44, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  cancelBtn: { backgroundColor: "#F3F4F6" },
  cancelText: { color: INK, fontSize: 14, fontFamily: fonts.semiBold },
  postBtn: { backgroundColor: GREEN },
  postText: { color: "#FFFFFF", fontSize: 14, fontFamily: fonts.semiBold },
});
