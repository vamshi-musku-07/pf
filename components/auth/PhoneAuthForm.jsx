import { Ionicons } from "@expo/vector-icons";
import { StatusBar } from "expo-status-bar";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { LinearGradient } from "expo-linear-gradient";
import {
  Image,
  Platform,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import KeyboardAwareScreen from "@/components/KeyboardAwareScreen";
import { fonts } from "@/constants/typography";
import OtpBoxes from "@/components/auth/OtpBoxes";
import { AuthErrorBanner } from "@/components/auth/AuthScreenLayout";
import { useBackendAuth } from "@/context/BackendAuthContext";
import { parseRedirectParam, getAuthRedirectParams } from "@/lib/authRedirect";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { onboardingKeyForUser } from "@/app/onboarding-setup";
import { IosSpinner } from "@/components/posts/CourtGameJoinSheet";

const PHONE_LENGTH = 10;
const OTP_LENGTH = 6;
const DEFAULT_RESEND_SECONDS = 30;

const BRAND_GREEN = "#00B665";
const APP_GREEN = "#9AEA62";
const TEXT_DARK = "#081126";

const COUNTRIES = [
  { code: "IN", label: "India", flag: "🇮🇳", dialCode: "+91", placeholder: "00000 00000" },
  { code: "US", label: "USA", flag: "🇺🇸", dialCode: "+1", placeholder: "(000) 000-0000" },
];

const OTP_COLORS = {
  active: BRAND_GREEN,
  border: "#E3E6EC",
  error: "#DC2626",
  filled: "#FFFFFF",
  input: "#FFFFFF",
  text: TEXT_DARK,
};

function maskPhone(digits, dialCode) {
  const clean = String(digits || "").replace(/\D/g, "");
  if (clean.length < 4) return `${dialCode}${clean}`;
  return `${dialCode} ${"X".repeat(Math.max(0, clean.length - 3))}${clean.slice(-3)}`;
}

function formatPhone(digits, countryCode) {
  const clean = String(digits || "").replace(/\D/g, "").slice(0, PHONE_LENGTH);
  if (countryCode === "US") {
    if (clean.length <= 3) return clean;
    if (clean.length <= 6) return `(${clean.slice(0, 3)}) ${clean.slice(3)}`;
    return `(${clean.slice(0, 3)}) ${clean.slice(3, 6)}-${clean.slice(6)}`;
  }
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
  const { sendPhoneOtp, signInWithPhone, backendUser } = useBackendAuth();

  const [step, setStep] = useState("phone"); // "phone" | "otp"
  const [countryCode, setCountryCode] = useState("IN");
  const [countryOpen, setCountryOpen] = useState(false);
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
  const country = useMemo(
    () => COUNTRIES.find((c) => c.code === countryCode) || COUNTRIES[0],
    [countryCode],
  );
  const fullPhone = `${country.dialCode}${digits}`;
  const phoneValid =
    digits.length === PHONE_LENGTH &&
    (countryCode === "US" ? /^[2-9]/.test(digits) : /^[6-9]/.test(digits));

  useEffect(() => {
    if (cooldown <= 0) return undefined;
    const timer = setTimeout(() => setCooldown((s) => s - 1), 1000);
    return () => clearTimeout(timer);
  }, [cooldown]);

  const navigateAfterAuth = useCallback(async () => {
    const uid = String(backendUser?._id || backendUser?.id || backendUser?.userId || "");
    const done = await AsyncStorage.getItem(onboardingKeyForUser(uid)).catch(() => null);
    if (done !== "1") {
      router.replace({
        pathname: "/onboarding-setup",
        params: params?.redirect ? { redirect: params.redirect } : undefined,
      });
      return;
    }
    if (redirectTarget?.pathname) {
      router.replace({ pathname: redirectTarget.pathname, params: redirectTarget.params });
      return;
    }
    router.replace("/(tabs)");
  }, [backendUser, params?.redirect, redirectTarget, router]);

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
        const result = await sendPhoneOtp(fullPhone);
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
    [fullPhone, phoneValid, sendPhoneOtp, sending],
  );

  const submitCode = useCallback(
    async (value) => {
      if (value.length !== OTP_LENGTH || verifyingRef.current) return;
      verifyingRef.current = true;
      setVerifying(true);
      setError("");
      try {
        await signInWithPhone(fullPhone, value);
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
    [fullPhone, navigateAfterAuth, signInWithPhone],
  );

  const onCodeChange = (next) => {
    setCode(next);
    setError("");
    if (next.length === OTP_LENGTH) submitCode(next);
  };

  const isPhoneStep = step === "phone";
  const sendDisabled = !phoneValid || cooldown > 0;
  const verifyDisabled = code.length !== OTP_LENGTH;

  return (
    <View style={{ flex: 1, backgroundColor: "#F4F5F9" }}>
      <LinearGradient
        colors={["#F7EEF1", "#F1F2F8", "#E9F1F7"]}
        locations={[0, 0.5, 1]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={StyleSheet.absoluteFillObject}
        pointerEvents="none"
      />
      <StatusBar style="dark" translucent backgroundColor="transparent" />

      <TouchableOpacity
        onPress={goBack}
        hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
        accessibilityRole="button"
        accessibilityLabel="Go back"
        style={[S.backBtn, { top: insets.top + 10 }]}
      >
        <Ionicons name="chevron-back" size={22} color={TEXT_DARK} />
      </TouchableOpacity>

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
            flex: 1,
            paddingHorizontal: 24,
            paddingTop: insets.top + 72,
            paddingBottom: Math.max(insets.bottom, 20) + 8,
          }}
        >
          <View style={{ width: "100%", maxWidth: 420, alignSelf: "center" }}>
            <View style={{ alignItems: "center", marginBottom: 14 }}>
              <Image
                source={
                  isPhoneStep
                    ? require("@/assets/images/mobile-login-illustration.png")
                    : require("@/assets/images/otp-phone-illustration.png")
                }
                style={{ width: 205, height: 148 }}
                resizeMode="contain"
              />
            </View>

            <Text style={S.title}>{isPhoneStep ? "Continue with Mobile" : "Enter OTP"}</Text>
            <Text style={S.subtitle}>
              {isPhoneStep ? (
                "We'll text you a 6-digit code.\nNew here? We'll create your account."
              ) : (
                <>
                  We sent a {OTP_LENGTH}-digit code to{"\n"}
                  <Text style={{ color: TEXT_DARK, fontWeight: "700" }}>
                    {maskPhone(digits, country.dialCode)}
                  </Text>
                </>
              )}
            </Text>

            <AuthErrorBanner message={error} />

            {isPhoneStep ? (
              <>
                <View style={{ zIndex: 10 }}>
                  <View
                    style={[
                      S.field,
                      phoneValid && { borderColor: BRAND_GREEN },
                    ]}
                  >
                    <TouchableOpacity
                      onPress={() => setCountryOpen((o) => !o)}
                      activeOpacity={0.75}
                      style={S.countryBtn}
                    >
                      <Text style={{ fontSize: 18 }}>{country.flag}</Text>
                      <Text style={S.dialCode}>{country.dialCode}</Text>
                      <Ionicons
                        name={countryOpen ? "chevron-up" : "chevron-down"}
                        size={15}
                        color="#6B7280"
                      />
                    </TouchableOpacity>
                    <View style={{ flex: 1, justifyContent: "center" }}>
                      {!digits ? (
                        <Text
                          pointerEvents="none"
                          style={[S.fieldInput, { position: "absolute", color: "#9CA3AF" }]}
                        >
                          {country.placeholder}
                        </Text>
                      ) : null}
                      <TextInput
                        ref={phoneInputRef}
                        value={formatPhone(digits, country.code)}
                        onFocus={() => setCountryOpen(false)}
                        onChangeText={(text) => {
                          setDigits(text.replace(/\D/g, "").slice(0, PHONE_LENGTH));
                          setError("");
                        }}
                        keyboardType="number-pad"
                        textContentType="telephoneNumber"
                        autoComplete="tel"
                        maxLength={country.code === "US" ? 14 : PHONE_LENGTH + 1}
                        autoFocus
                        onSubmitEditing={() => requestCode()}
                        style={S.fieldInput}
                      />
                    </View>
                  </View>

                  {countryOpen ? (
                    <View style={S.dropdown}>
                      {COUNTRIES.map((c, idx) => {
                        const active = c.code === country.code;
                        return (
                          <TouchableOpacity
                            key={c.code}
                            onPress={() => {
                              setCountryCode(c.code);
                              setCountryOpen(false);
                              setError("");
                            }}
                            activeOpacity={0.75}
                            style={[
                              S.dropdownItem,
                              idx > 0 && { borderTopWidth: 1, borderTopColor: "#F3F4F6" },
                              active && { backgroundColor: "#F0FDF4" },
                            ]}
                          >
                            <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
                              <Text style={{ fontSize: 18 }}>{c.flag}</Text>
                              <Text style={{ fontSize: 15, fontWeight: active ? "700" : "500", color: TEXT_DARK }}>
                                {c.label}
                              </Text>
                              <Text style={{ fontSize: 14, fontWeight: "600", color: "#6B7280" }}>
                                {c.dialCode}
                              </Text>
                            </View>
                            {active ? (
                              <Ionicons name="checkmark-circle" size={18} color={BRAND_GREEN} />
                            ) : null}
                          </TouchableOpacity>
                        );
                      })}
                    </View>
                  ) : null}
                </View>

                <View style={{ height: 14 }} />

                <TouchableOpacity
                  onPress={() => requestCode()}
                  disabled={sendDisabled || sending}
                  activeOpacity={0.88}
                  style={[S.primaryBtn, sendDisabled && { opacity: 0.55 }]}
                >
                  {sending ? (
                    <IosSpinner size={20} color={TEXT_DARK} />
                  ) : (
                    <Text style={S.primaryText}>Send OTP</Text>
                  )}
                </TouchableOpacity>

                {cooldown > 0 ? (
                  <Text style={[S.footerText, { marginTop: 16, color: "#6B7280" }]}>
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

                {hint && !error ? (
                  <Text style={[S.footerText, { marginTop: 14, color: "#6B7280", fontSize: 13 }]}>
                    {hint}
                  </Text>
                ) : null}

                <View style={{ height: 26 }} />

                <TouchableOpacity
                  onPress={() => submitCode(code)}
                  disabled={verifyDisabled || verifying}
                  activeOpacity={0.88}
                  style={[S.primaryBtn, verifyDisabled && { opacity: 0.55 }]}
                >
                  {verifying ? (
                    <IosSpinner size={20} color={TEXT_DARK} />
                  ) : (
                    <Text style={S.primaryText}>Verify OTP</Text>
                  )}
                </TouchableOpacity>

                <TouchableOpacity
                  onPress={() => requestCode({ resend: true })}
                  disabled={cooldown > 0 || sending}
                  style={{ alignItems: "center", marginTop: 26 }}
                >
                  {sending ? (
                    <IosSpinner size={16} color={BRAND_GREEN} />
                  ) : cooldown > 0 ? (
                    <Text style={S.footerText}>
                      Resend code in <Text style={{ fontWeight: "800" }}>{cooldown}s</Text>
                    </Text>
                  ) : (
                    <Text style={S.footerText}>
                      Didn&apos;t get a code? <Text style={S.footerLink}>Resend</Text>
                    </Text>
                  )}
                </TouchableOpacity>

                <TouchableOpacity onPress={goBack} style={{ alignItems: "center", marginTop: 16 }}>
                  <Text style={[S.footerText, { color: "#6B7280", fontSize: 13 }]}>
                    Wrong number? <Text style={S.footerLink}>Change</Text>
                  </Text>
                </TouchableOpacity>
              </>
            )}
          </View>
        </View>
      </KeyboardAwareScreen>
    </View>
  );
}

const softShadow = Platform.select({
  ios: {
    shadowColor: "#94A3B8",
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.12,
    shadowRadius: 14,
  },
  android: { elevation: 2 },
  default: {},
});

const S = StyleSheet.create({
  backBtn: {
    position: "absolute",
    left: 16,
    zIndex: 20,
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: "rgba(255,255,255,0.85)",
    alignItems: "center",
    justifyContent: "center",
  },
  title: {
    fontSize: 34,
    fontFamily: fonts.jakarta,
    color: TEXT_DARK,
    textAlign: "center",
    letterSpacing: -0.8,
  },
  subtitle: {
    fontSize: 15.5,
    lineHeight: 23,
    fontFamily: fonts.medium,
    color: "#6B7280",
    textAlign: "center",
    marginTop: 10,
    marginBottom: 32,
  },
  field: {
    flexDirection: "row",
    alignItems: "center",
    height: 60,
    borderRadius: 16,
    backgroundColor: "#FFFFFF",
    borderWidth: 1.5,
    borderColor: "#FFFFFF",
    paddingHorizontal: 16,
    ...softShadow,
  },
  fieldInput: {
    fontSize: 18,
    fontFamily: fonts.oswaldMedium,
    color: TEXT_DARK,
    letterSpacing: 0.6,
  },
  countryBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingRight: 10,
    marginRight: 12,
    borderRightWidth: 1,
    borderRightColor: "#E5E7EB",
    height: 30,
  },
  dialCode: {
    fontSize: 17,
    fontFamily: fonts.oswaldSemiBold,
    color: TEXT_DARK,
  },
  dropdown: {
    marginTop: 8,
    backgroundColor: "#FFFFFF",
    borderRadius: 16,
    overflow: "hidden",
    ...softShadow,
  },
  dropdownItem: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingVertical: 14,
    backgroundColor: "#FFFFFF",
  },
  primaryBtn: {
    height: 60,
    borderRadius: 16,
    backgroundColor: APP_GREEN,
    alignItems: "center",
    justifyContent: "center",
    ...Platform.select({
      ios: {
        shadowColor: BRAND_GREEN,
        shadowOffset: { width: 0, height: 8 },
        shadowOpacity: 0.25,
        shadowRadius: 14,
      },
      android: { elevation: 4 },
      default: {},
    }),
  },
  primaryText: {
    color: TEXT_DARK,
    fontSize: 17,
    fontFamily: fonts.oswaldBold,
    letterSpacing: 0.5,
  },
  footerText: {
    fontSize: 14,
    color: TEXT_DARK,
    fontWeight: "500",
    textAlign: "center",
  },
  footerLink: {
    color: BRAND_GREEN,
    fontWeight: "700",
  },
});
