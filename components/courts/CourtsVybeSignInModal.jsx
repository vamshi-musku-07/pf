import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import Text from "./PlayText";
import { useHomeTheme } from "./usePlayTheme";
import {
  resendCourtsVybeOtp,
  sendCourtsVybeOtp,
  verifyCourtsVybeOtp,
} from "./courtsVybeSession";

function digitsOnly(value) {
  return String(value || "").replace(/\D/g, "");
}

function normalizePhoneInput(value) {
  const digits = digitsOnly(value);
  if (digits.length === 10) return digits;
  if (digits.length === 12 && digits.startsWith("91")) return digits.slice(2);
  if (digits.length === 11 && digits.startsWith("0")) return digits.slice(1);
  return digits;
}

export default function CourtsVybeSignInModal({
  visible,
  initialPhone = "",
  onVerified,
  onCancel,
}) {
  const { colors, isDark } = useHomeTheme();
  const [step, setStep] = useState("phone");
  const [phone, setPhone] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [hint, setHint] = useState("");

  useEffect(() => {
    if (!visible) return;
    setStep("phone");
    setCode("");
    setBusy(false);
    setError("");
    setHint("");
    setPhone(normalizePhoneInput(initialPhone));
  }, [visible, initialPhone]);

  const phoneReady = useMemo(() => normalizePhoneInput(phone).length === 10, [phone]);
  const codeReady = useMemo(() => digitsOnly(code).length >= 4, [code]);

  const sendOtp = useCallback(async () => {
    if (!phoneReady || busy) return;
    setBusy(true);
    setError("");
    setHint("");
    try {
      const national = normalizePhoneInput(phone);
      const result = await sendCourtsVybeOtp(national);
      setPhone(national);
      setStep("code");
      setHint(
        result?.bypass
          ? result.message || "Dev bypass enabled. Enter the bypass code."
          : result?.message || `OTP sent to +91 ${national}`,
      );
    } catch (err) {
      setError(err?.message || "Could not send OTP");
    } finally {
      setBusy(false);
    }
  }, [busy, phone, phoneReady]);

  const resendOtp = useCallback(async () => {
    if (!phoneReady || busy) return;
    setBusy(true);
    setError("");
    try {
      const national = normalizePhoneInput(phone);
      const result = await resendCourtsVybeOtp(national);
      setHint(result?.message || "OTP resent");
    } catch (err) {
      setError(err?.message || "Could not resend OTP");
    } finally {
      setBusy(false);
    }
  }, [busy, phone, phoneReady]);

  const verify = useCallback(async () => {
    if (!codeReady || busy) return;
    setBusy(true);
    setError("");
    try {
      const national = normalizePhoneInput(phone);
      const result = await verifyCourtsVybeOtp(national, digitsOnly(code));
      onVerified?.(result);
    } catch (err) {
      setError(err?.message || "Invalid OTP");
    } finally {
      setBusy(false);
    }
  }, [busy, code, codeReady, onVerified, phone]);

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onCancel}>
      <SafeAreaView
        style={[styles.root, { backgroundColor: colors.bg }]}
        edges={["top", "left", "right", "bottom"]}
      >
        <KeyboardAvoidingView
          style={styles.flex}
          behavior={Platform.OS === "ios" ? "padding" : undefined}
        >
          <View style={styles.header}>
            <Text style={[styles.title, { color: colors.text }]}>Courts sign-in</Text>
            <Pressable onPress={onCancel} hitSlop={10} disabled={busy}>
              <Text style={{ color: colors.textSecondary, fontSize: 15 }}>Cancel</Text>
            </Pressable>
          </View>

          <View style={styles.body}>
            <Text style={[styles.lead, { color: colors.textSecondary }]}>
              Court bookings run on PlayFlash. Verify your phone once to continue payment.
            </Text>

            {step === "phone" ? (
              <>
                <Text style={[styles.label, { color: colors.text }]}>Mobile number</Text>
                <View
                  style={[
                    styles.inputRow,
                    {
                      backgroundColor: colors.surfaceMuted,
                      borderColor: colors.border,
                    },
                  ]}
                >
                  <Text style={[styles.prefix, { color: colors.textSecondary }]}>+91</Text>
                  <TextInput
                    value={phone}
                    onChangeText={(v) => setPhone(normalizePhoneInput(v).slice(0, 10))}
                    keyboardType="phone-pad"
                    placeholder="10-digit number"
                    placeholderTextColor={colors.textMuted}
                    style={[styles.input, { color: colors.text }]}
                    editable={!busy}
                    maxLength={10}
                    autoFocus
                  />
                </View>
                <Pressable
                  onPress={sendOtp}
                  disabled={!phoneReady || busy}
                  style={[
                    styles.cta,
                    {
                      backgroundColor: colors.cta,
                      opacity: !phoneReady || busy ? 0.5 : 1,
                    },
                  ]}
                >
                  {busy ? (
                    <ActivityIndicator color={colors.ctaText} />
                  ) : (
                    <Text style={[styles.ctaText, { color: colors.ctaText }]}>Send OTP</Text>
                  )}
                </Pressable>
              </>
            ) : (
              <>
                <Text style={[styles.label, { color: colors.text }]}>Enter OTP</Text>
                <Text style={[styles.sub, { color: colors.textSecondary }]}>
                  Sent to +91 {normalizePhoneInput(phone)}
                </Text>
                <TextInput
                  value={code}
                  onChangeText={(v) => setCode(digitsOnly(v).slice(0, 8))}
                  keyboardType="number-pad"
                  placeholder="OTP"
                  placeholderTextColor={colors.textMuted}
                  style={[
                    styles.codeInput,
                    {
                      color: colors.text,
                      backgroundColor: colors.surfaceMuted,
                      borderColor: colors.border,
                    },
                  ]}
                  editable={!busy}
                  autoFocus
                />
                <Pressable
                  onPress={verify}
                  disabled={!codeReady || busy}
                  style={[
                    styles.cta,
                    {
                      backgroundColor: colors.cta,
                      opacity: !codeReady || busy ? 0.5 : 1,
                    },
                  ]}
                >
                  {busy ? (
                    <ActivityIndicator color={colors.ctaText} />
                  ) : (
                    <Text style={[styles.ctaText, { color: colors.ctaText }]}>Verify & continue</Text>
                  )}
                </Pressable>
                <Pressable onPress={resendOtp} disabled={busy} style={styles.linkBtn}>
                  <Text style={{ color: isDark ? colors.accent : colors.text }}>Resend OTP</Text>
                </Pressable>
                <Pressable
                  onPress={() => {
                    setStep("phone");
                    setCode("");
                    setError("");
                  }}
                  disabled={busy}
                  style={styles.linkBtn}
                >
                  <Text style={{ color: colors.textSecondary }}>Change number</Text>
                </Pressable>
              </>
            )}

            {hint ? (
              <Text style={[styles.hint, { color: colors.textSecondary }]}>{hint}</Text>
            ) : null}
            {error ? <Text style={styles.error}>{error}</Text> : null}
          </View>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  flex: { flex: 1 },
  header: {
    height: 56,
    paddingHorizontal: 16,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  title: { fontSize: 18, fontWeight: "700" },
  body: { paddingHorizontal: 20, paddingTop: 8 },
  lead: { fontSize: 14, lineHeight: 20, marginBottom: 24 },
  label: { fontSize: 14, fontWeight: "600", marginBottom: 8 },
  sub: { fontSize: 13, marginBottom: 12 },
  inputRow: {
    flexDirection: "row",
    alignItems: "center",
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 12,
    paddingHorizontal: 14,
    height: 52,
  },
  prefix: { fontSize: 16, marginRight: 8, fontWeight: "600" },
  input: { flex: 1, fontSize: 16, paddingVertical: 0 },
  codeInput: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 12,
    height: 52,
    paddingHorizontal: 14,
    fontSize: 20,
    letterSpacing: 6,
    marginBottom: 4,
  },
  cta: {
    marginTop: 16,
    height: 52,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
  },
  ctaText: { fontSize: 16, fontWeight: "700" },
  linkBtn: { marginTop: 16, alignItems: "center", paddingVertical: 4 },
  hint: { marginTop: 16, fontSize: 13, lineHeight: 18 },
  error: { marginTop: 12, color: "#DC2626", fontSize: 13, lineHeight: 18 },
});
