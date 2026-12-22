import { Ionicons } from "@expo/vector-icons";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import useKeyboardInset from "@/hooks/useKeyboardInset";
import { fonts } from "@/constants/typography";
import OtpBoxes from "@/components/auth/OtpBoxes";
import { IosSpinner } from "@/components/posts/CourtGameJoinSheet";
import {
  linkEmailSendOtpAPI,
  linkEmailVerifyAPI,
  linkPhoneSendOtpAPI,
  linkPhoneVerifyAPI,
} from "@/services/ProfileApi";

const OTP_LENGTH = 6;
const PHONE_LENGTH = 10;
const BRAND_GREEN = "#00B665";
const TEXT_DARK = "#081126";
const MUTED = "#6B7280";
const BORDER = "#E3E6EC";
const ERROR = "#DC2626";
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

const OTP_COLORS = {
  active: BRAND_GREEN,
  border: BORDER,
  error: ERROR,
  filled: "#FFFFFF",
  input: "#FFFFFF",
  text: TEXT_DARK,
};

const formatPhone = (digits) => {
  const clean = String(digits || "").replace(/\D/g, "").slice(0, PHONE_LENGTH);
  return clean.length <= 5 ? clean : `${clean.slice(0, 5)} ${clean.slice(5)}`;
};

const ERROR_COPY = {
  EMAIL_IN_USE: "This email is already linked to another PlayFlash account.",
  PHONE_IN_USE: "This mobile number is already linked to another PlayFlash account.",
  OTP_EXPIRED: "That code has expired. Request a new one.",
  OTP_MAX_ATTEMPTS: "Too many incorrect attempts. Request a new code.",
  ALREADY_LINKED: null,
  PRIMARY_IDENTIFIER: null,
};

const readError = (err, fallback) => {
  const data = err?.response?.data;
  if (data?.code === "OTP_INVALID") {
    const left = Number(data.attemptsLeft);
    return Number.isFinite(left) && left > 0
      ? `Incorrect code. ${left} attempt${left === 1 ? "" : "s"} left.`
      : "Incorrect code. Please try again.";
  }
  if (data?.code && ERROR_COPY[data.code]) return ERROR_COPY[data.code];
  if (data?.errors?.length) return data.errors.map((e) => e.message).join("\n");
  return data?.message || err?.message || fallback;
};

/**
 * Bottom sheet to link a verified email or mobile number to the signed-in account.
 * Step 1: enter the email / number. Step 2: enter the 6-digit code sent to it.
 */
export default function LinkContactSheet({ visible, mode = "email", currentValue = "", onClose, onLinked }) {
  const insets = useSafeAreaInsets();
  const keyboardInset = useKeyboardInset();
  const isEmail = mode === "email";

  const [step, setStep] = useState("input");
  const [value, setValue] = useState("");
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [sending, setSending] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [resendIn, setResendIn] = useState(0);
  const [shakeKey, setShakeKey] = useState(0);
  const timerRef = useRef(null);

  const stopTimer = () => {
    if (timerRef.current) clearInterval(timerRef.current);
    timerRef.current = null;
  };

  const startTimer = useCallback((seconds) => {
    stopTimer();
    const total = Math.max(0, Math.ceil(Number(seconds) || 0));
    setResendIn(total);
    if (!total) return;
    timerRef.current = setInterval(() => {
      setResendIn((prev) => {
        if (prev <= 1) {
          stopTimer();
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
  }, []);

  useEffect(() => {
    if (!visible) return;
    setStep("input");
    setCode("");
    setError("");
    setValue("");
    stopTimer();
    setResendIn(0);
  }, [visible, mode]);

  useEffect(() => () => stopTimer(), []);

  const normalized = isEmail ? value.trim().toLowerCase() : value.replace(/\D/g, "");
  const inputValid = isEmail ? EMAIL_REGEX.test(normalized) : normalized.length === PHONE_LENGTH;
  const destinationLabel = isEmail ? normalized : `+91 ${formatPhone(normalized)}`;

  const sendCode = async () => {
    if (!inputValid || sending) return;
    setError("");
    setSending(true);
    try {
      const res = isEmail
        ? await linkEmailSendOtpAPI(normalized)
        : await linkPhoneSendOtpAPI(normalized);
      setStep("code");
      setCode("");
      startTimer(res?.resendIn ?? 30);
    } catch (err) {
      const data = err?.response?.data;
      if (data?.code === "OTP_COOLDOWN" && data?.retryAfter) {
        // A code was sent moments ago; let the user enter it.
        setStep("code");
        startTimer(data.retryAfter);
      }
      setError(readError(err, "Could not send the code. Please try again."));
    } finally {
      setSending(false);
    }
  };

  const verify = async (fullCode) => {
    if (verifying || fullCode.length !== OTP_LENGTH) return;
    setError("");
    setVerifying(true);
    try {
      const res = isEmail
        ? await linkEmailVerifyAPI(normalized, fullCode)
        : await linkPhoneVerifyAPI(normalized, fullCode);
      stopTimer();
      await onLinked?.(res?.data, res?.message);
    } catch (err) {
      setError(readError(err, "Could not verify the code. Please try again."));
      setShakeKey((k) => k + 1);
      setCode("");
    } finally {
      setVerifying(false);
    }
  };

  const onCodeChange = (next) => {
    const clean = String(next || "").replace(/\D/g, "").slice(0, OTP_LENGTH);
    setCode(clean);
    if (error) setError("");
    if (clean.length === OTP_LENGTH) verify(clean);
  };

  const close = () => {
    if (sending || verifying) return;
    stopTimer();
    onClose?.();
  };

  const title = currentValue
    ? isEmail ? "Change email" : "Change mobile number"
    : isEmail ? "Add email" : "Add mobile number";

  const subtitle =
    step === "input"
      ? isEmail
        ? "We'll send a 6-digit code to verify it. Once verified, you can sign in with this email."
        : "We'll text a 6-digit code to verify it. Once verified, you can sign in with this number."
      : `Enter the 6-digit code sent to ${destinationLabel}.`;

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={close}>
      <Pressable style={{ flex: 1, backgroundColor: "rgba(0,0,0,0.45)" }} onPress={close} />
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        style={{
          position: "absolute",
          left: 0,
          right: 0,
          bottom: Platform.OS === "android" ? keyboardInset : 0,
        }}
      >
        <View
          style={{
            backgroundColor: "#FFFFFF",
            borderTopLeftRadius: 24,
            borderTopRightRadius: 24,
            paddingHorizontal: 22,
            paddingTop: 12,
            paddingBottom: Math.max(insets.bottom, 16) + 8,
          }}
        >
          <View style={{ alignSelf: "center", width: 40, height: 4, borderRadius: 2, backgroundColor: "#E5E7EB", marginBottom: 16 }} />

          <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
            <Text style={{ fontFamily: fonts.jakarta, fontSize: 22, color: TEXT_DARK }}>{title}</Text>
            <TouchableOpacity onPress={close} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
              <Ionicons name="close" size={22} color={MUTED} />
            </TouchableOpacity>
          </View>
          <Text style={{ fontFamily: fonts.medium, fontSize: 14, color: MUTED, marginTop: 6, lineHeight: 20 }}>
            {subtitle}
          </Text>

          {step === "input" ? (
            <View
              style={{
                marginTop: 20,
                flexDirection: "row",
                alignItems: "center",
                borderWidth: 1,
                borderColor: error ? ERROR : BORDER,
                borderRadius: 14,
                paddingHorizontal: 14,
                height: 54,
              }}
            >
              {isEmail ? (
                <Ionicons name="mail-outline" size={20} color={MUTED} />
              ) : (
                <Text style={{ fontSize: 16, fontWeight: "700", color: TEXT_DARK }}>🇮🇳 +91</Text>
              )}
              <TextInput
                value={isEmail ? value : formatPhone(value)}
                onChangeText={(t) => {
                  setValue(isEmail ? t : t.replace(/\D/g, "").slice(0, PHONE_LENGTH));
                  if (error) setError("");
                }}
                placeholder={isEmail ? "you@example.com" : "00000 00000"}
                placeholderTextColor="#9CA3AF"
                keyboardType={isEmail ? "email-address" : "phone-pad"}
                autoCapitalize="none"
                autoCorrect={false}
                autoComplete={isEmail ? "email" : "tel"}
                textContentType={isEmail ? "emailAddress" : "telephoneNumber"}
                autoFocus
                editable={!sending}
                returnKeyType="send"
                onSubmitEditing={sendCode}
                style={{ flex: 1, marginLeft: 10, fontSize: 16, color: TEXT_DARK, fontWeight: "600" }}
              />
            </View>
          ) : (
            <View style={{ marginTop: 20 }}>
              <OtpBoxes
                value={code}
                onChange={onCodeChange}
                length={OTP_LENGTH}
                error={Boolean(error)}
                disabled={verifying}
                shakeKey={shakeKey}
                colors={OTP_COLORS}
              />
              <View style={{ flexDirection: "row", justifyContent: "space-between", marginTop: 14 }}>
                <TouchableOpacity
                  disabled={verifying}
                  onPress={() => {
                    stopTimer();
                    setResendIn(0);
                    setStep("input");
                    setCode("");
                    setError("");
                  }}
                >
                  <Text style={{ color: TEXT_DARK, fontWeight: "700", fontSize: 13 }}>
                    {isEmail ? "Change email" : "Change number"}
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity disabled={resendIn > 0 || sending || verifying} onPress={sendCode}>
                  <Text
                    style={{
                      color: resendIn > 0 ? "#9CA3AF" : BRAND_GREEN,
                      fontWeight: "700",
                      fontSize: 13,
                    }}
                  >
                    {resendIn > 0 ? `Resend in ${resendIn}s` : sending ? "Sending…" : "Resend code"}
                  </Text>
                </TouchableOpacity>
              </View>
            </View>
          )}

          {error ? (
            <View
              style={{
                flexDirection: "row",
                alignItems: "flex-start",
                marginTop: 14,
                padding: 12,
                borderRadius: 12,
                backgroundColor: "#FEF2F2",
              }}
            >
              <Ionicons name="alert-circle" size={18} color={ERROR} style={{ marginTop: 1 }} />
              <Text style={{ flex: 1, marginLeft: 8, color: ERROR, fontSize: 13, lineHeight: 18 }}>{error}</Text>
            </View>
          ) : null}

          <TouchableOpacity
            activeOpacity={0.85}
            disabled={step === "input" ? !inputValid || sending : code.length !== OTP_LENGTH || verifying}
            onPress={step === "input" ? sendCode : () => verify(code)}
            style={{
              marginTop: 20,
              height: 54,
              borderRadius: 16,
              alignItems: "center",
              justifyContent: "center",
              backgroundColor: "#111827",
              opacity:
                (step === "input" ? !inputValid : code.length !== OTP_LENGTH) && !sending && !verifying ? 0.45 : 1,
            }}
          >
            {sending || verifying ? (
              <IosSpinner size={20} color="#FFFFFF" />
            ) : (
              <Text style={{ fontFamily: fonts.oswaldBold, fontSize: 16, color: "#FFFFFF", letterSpacing: 0.5 }}>
                {step === "input" ? "SEND CODE" : "VERIFY"}
              </Text>
            )}
          </TouchableOpacity>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}
