import { Ionicons } from "@expo/vector-icons";
import { StatusBar } from "expo-status-bar";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Image,
  ImageBackground,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import KeyboardAwareScreen from "@/components/KeyboardAwareScreen";
import OtpBoxes from "@/components/auth/OtpBoxes";
import {
  AuthErrorBanner,
  AuthPrimaryButton,
  AUTH_INPUT_BG,
  AUTH_LINK,
  AUTH_SHEET_RADIUS,
} from "@/components/auth/AuthScreenLayout";
import { useBackendAuth } from "@/context/BackendAuthContext";
import { parseRedirectParam, getAuthRedirectParams } from "@/lib/authRedirect";

const PHONE_LENGTH = 10;
const OTP_LENGTH = 6;
const DEFAULT_RESEND_SECONDS = 30;

const OTP_COLORS = {
  active: "#111827",
  border: "#E5E7EB",
  error: "#DC2626",
  filled: "#FFFFFF",
  input: AUTH_INPUT_BG,
  text: "#111827",
};

function formatIndianMobile(digits) {
  const clean = String(digits || "").replace(/\D/g, "").slice(0, PHONE_LENGTH);
  return clean.length <= 5 ? clean : `${clean.slice(0, 5)} ${clean.slice(5)}`;
}

function errorMessage(err, fallback) {
  const data = err?.response?.data;
  if (data?.errors?.length) return data.errors.map((e) => e.message).join("\n");
  return data?.message || err?.message || fallback;
}

/**
 * Mobile number sign in / sign up: enter number -> enter SMS code.
 * New numbers create an account automatically (same as Google sign in).
 */
export default function PhoneAuthForm() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams();
  const { sendPhoneOtp, signInWithPhone } = useBackendAuth();

  const [step, setStep] = useState("phone"); // "phone" | "otp"
  const [digits, setDigits] = useState("");
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [hint, setHint] = useState("");
  const [sending, setSending] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const [shakeKey, setShakeKey] = useState(0);
  const verifyingRef = useRef(false);
  const phoneInputRef = useRef(null);

  const authRedirectParams = getAuthRedirectParams(params.redirect);
  const redirectTarget = useMemo(() => parseRedirectParam(params.redirect), [params.redirect]);
  const phoneValid = digits.length === PHONE_LENGTH && /^[6-9]/.test(digits);

  useEffect(() => {
    if (cooldown <= 0) return undefined;
    const timer = setTimeout(() => setCooldown((s) => s - 1), 1000);
    return () => clearTimeout(timer);
  }, [cooldown]);

  const navigateAfterAuth = useCallback(() => {
    if (redirectTarget?.pathname) {
      router.replace({ pathname: redirectTarget.pathname, params: redirectTarget.params });
      return;
    }
    router.replace("/(tabs)");
  }, [redirectTarget, router]);

  const goBack = useCallback(() => {
    if (step === "otp") {
      setStep("phone");
      setCode("");
      setError("");
      setHint("");
      return;
    }
    if (router.canGoBack()) router.back();
    else router.replace({ pathname: "/(auth)/sign-in", params: authRedirectParams });
  }, [authRedirectParams, router, step]);

  const requestCode = useCallback(
    async ({ resend = false } = {}) => {
      if (!phoneValid || sending) return;
      setSending(true);
      setError("");
      try {
        const result = await sendPhoneOtp(digits);
        setCooldown(Number(result?.resendIn) || DEFAULT_RESEND_SECONDS);
        setHint(
          result?.devCode
            ? `Dev mode — no SMS is sent. Your code: ${result.devCode}`
            : result?.bypass
              ? "Dev bypass is on. Use the bypass code."
              : resend
                ? "A new code was sent."
                : "",
        );
        if (resend) {
          setCode("");
          setShakeKey((k) => k + 1);
        }
        setStep("otp");
      } catch (err) {
        const retryAfter = Number(err?.response?.data?.retryAfter);
        if (retryAfter > 0 && retryAfter <= 600) setCooldown(retryAfter);
        setError(errorMessage(err, "Could not send the code. Please try again."));
      } finally {
        setSending(false);
      }
    },
    [digits, phoneValid, sendPhoneOtp, sending],
  );

  const submitCode = useCallback(
    async (value) => {
      if (value.length !== OTP_LENGTH || verifyingRef.current) return;
      verifyingRef.current = true;
      setVerifying(true);
      setError("");
      try {
        await signInWithPhone(digits, value);
        navigateAfterAuth();
      } catch (err) {
        setError(errorMessage(err, "Verification failed. Please try again."));
        setCode("");
        setShakeKey((k) => k + 1);
      } finally {
        verifyingRef.current = false;
        setVerifying(false);
      }
    },
    [digits, navigateAfterAuth, signInWithPhone],
  );

  const onCodeChange = (next) => {
    setCode(next);
    setError("");
    if (next.length === OTP_LENGTH) submitCode(next);
  };

  const isPhoneStep = step === "phone";

  return (
    <ImageBackground
      source={require("@/assets/images/auth-background-court.png")}
      resizeMode="stretch"
      style={{ flex: 1, backgroundColor: "#0F4F59" }}
      imageStyle={{ width: "100%", height: "100%" }}
    >
      <StatusBar style="light" translucent backgroundColor="transparent" />

      <KeyboardAwareScreen
        backgroundColor="transparent"
        edges={["bottom"]}
        horizontalPadding={0}
        centerWhenIdle={false}
        bottomOffset={28}
        keyboardDismissMode="none"
        contentContainerStyle={{ flexGrow: 1, paddingTop: 0 }}
      >
        <View
          style={{
            height: 150 + insets.top,
            alignItems: "center",
            justifyContent: "flex-end",
            paddingBottom: 12,
          }}
        >
          <View style={{ width: 240, height: 78 }}>
            <Image
              source={require("@/assets/logos/applogo.png")}
              style={{ width: "100%", height: "100%" }}
              resizeMode="contain"
            />
          </View>
        </View>

        <View
          style={{
            flex: 1,
            marginHorizontal: 8,
            marginBottom: 12,
            backgroundColor: "#FFFFFF",
            borderRadius: AUTH_SHEET_RADIUS,
            paddingHorizontal: 24,
            paddingTop: 18,
            paddingBottom: Math.max(insets.bottom, 20),
            minHeight: 560,
            shadowColor: "#111827",
            shadowOffset: { width: 0, height: -5 },
            shadowOpacity: 0.12,
            shadowRadius: 14,
            elevation: 12,
          }}
        >
          <View style={{ width: "100%", maxWidth: 420, alignSelf: "center" }}>
            <TouchableOpacity
              onPress={goBack}
              hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
              style={{ flexDirection: "row", alignItems: "center", marginBottom: 14 }}
              accessibilityRole="button"
              accessibilityLabel="Go back"
            >
              <Ionicons name="chevron-back" size={24} color="#6B7280" />
              <Text style={{ color: "#6B7280", fontSize: 14, fontWeight: "600" }}>Back</Text>
            </TouchableOpacity>

            <Text
              style={{
                fontSize: 26,
                fontWeight: "800",
                color: "#111827",
                letterSpacing: -0.4,
                textAlign: "center",
                marginBottom: 8,
              }}
            >
              {isPhoneStep ? "Continue with mobile" : "Enter verification code"}
            </Text>
            <Text
              style={{
                fontSize: 14,
                lineHeight: 20,
                color: "#9CA3AF",
                textAlign: "center",
                marginBottom: 22,
                paddingHorizontal: 8,
              }}
            >
              {isPhoneStep ? (
                "We'll text you a 6-digit code. New here? We'll create your account."
              ) : (
                <>
                  We sent a 6-digit code to{"\n"}
                  <Text style={{ color: AUTH_LINK, fontWeight: "700" }}>
                    +91 {formatIndianMobile(digits)}
                  </Text>
                </>
              )}
            </Text>

            <AuthErrorBanner message={error} />

            {isPhoneStep ? (
              <>
                <View
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    backgroundColor: AUTH_INPUT_BG,
                    borderRadius: 999,
                    paddingHorizontal: 18,
                    height: 54,
                    marginBottom: 12,
                  }}
                >
                  <Ionicons name="call-outline" size={20} color="#9CA3AF" style={{ marginRight: 10 }} />
                  <Text style={{ fontSize: 16, fontWeight: "700", color: "#111827", marginRight: 10 }}>
                    +91
                  </Text>
                  <TextInput
                    ref={phoneInputRef}
                    value={formatIndianMobile(digits)}
                    onChangeText={(text) => {
                      setDigits(text.replace(/\D/g, "").slice(0, PHONE_LENGTH));
                      setError("");
                    }}
                    placeholder="00000 00000"
                    placeholderTextColor="#9CA3AF"
                    keyboardType="number-pad"
                    textContentType="telephoneNumber"
                    autoComplete="tel"
                    maxLength={PHONE_LENGTH + 1}
                    autoFocus
                    onSubmitEditing={() => requestCode()}
                    style={{ flex: 1, color: "#111827", fontSize: 16, fontWeight: "600" }}
                  />
                </View>

                <AuthPrimaryButton
                  label="Send code"
                  onPress={() => requestCode()}
                  disabled={!phoneValid || cooldown > 0}
                  loading={sending}
                />
                {cooldown > 0 ? (
                  <Text style={{ textAlign: "center", color: "#9CA3AF", fontSize: 13, marginTop: 12 }}>
                    Try again in {cooldown}s
                  </Text>
                ) : null}
              </>
            ) : (
              <>
                <OtpBoxes
                  value={code}
                  onChange={onCodeChange}
                  length={OTP_LENGTH}
                  error={Boolean(error)}
                  disabled={verifying}
                  shakeKey={shakeKey}
                  colors={OTP_COLORS}
                />

                {verifying ? <ActivityIndicator style={{ marginTop: 18 }} color="#111827" /> : null}
                {hint && !error ? (
                  <Text style={{ textAlign: "center", color: "#6B7280", fontSize: 13, marginTop: 14 }}>
                    {hint}
                  </Text>
                ) : null}

                <TouchableOpacity
                  onPress={() => requestCode({ resend: true })}
                  disabled={cooldown > 0 || sending}
                  style={{ alignItems: "center", marginTop: 22 }}
                >
                  {sending ? (
                    <Text style={{ color: AUTH_LINK, fontWeight: "700" }}>Sending…</Text>
                  ) : cooldown > 0 ? (
                    <Text style={{ color: "#9CA3AF", fontSize: 14 }}>
                      Resend code in <Text style={{ fontWeight: "800" }}>{cooldown}s</Text>
                    </Text>
                  ) : (
                    <Text style={{ fontSize: 14, color: "#6B7280" }}>
                      Didn&apos;t get a code?{" "}
                      <Text style={{ color: AUTH_LINK, fontWeight: "800" }}>Resend</Text>
                    </Text>
                  )}
                </TouchableOpacity>

                <TouchableOpacity onPress={goBack} style={{ alignItems: "center", marginTop: 16 }}>
                  <Text style={{ fontSize: 13, color: "#6B7280", textDecorationLine: "underline" }}>
                    Change mobile number
                  </Text>
                </TouchableOpacity>
              </>
            )}
          </View>
        </View>
      </KeyboardAwareScreen>
    </ImageBackground>
  );
}
