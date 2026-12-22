import { Ionicons } from "@expo/vector-icons";
import { StatusBar } from "expo-status-bar";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { LinearGradient } from "expo-linear-gradient";
import {
  Alert,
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
import { AuthErrorBanner, GoogleMark } from "@/components/auth/AuthScreenLayout";
import { IosSpinner } from "@/components/posts/CourtGameJoinSheet";
import { onboardingKeyForUser } from "@/app/onboarding-setup";
import { useBackendAuth } from "@/context/BackendAuthContext";
import { useGoogleAuth } from "@/hooks/useGoogleAuth";
import { useAppleAuth } from "@/hooks/useAppleAuth";
import {
  getAuthRedirectParams,
  parseRedirectParam,
} from "@/lib/authRedirect";
import { showToast } from "@/context/ToastContext";

const BRAND_GREEN = "#00B665";
const APP_GREEN = "#9AEA62";
const TEXT_DARK = "#081126";
const LINK_GREEN = "#00B665";

const COPY = {
  signIn: {
    title: "Hello Again!",
    subtitle: "Welcome back, you've\nbeen missed!",
    primary: "Sign In",
    footerPrefix: "Not a member?",
    footerAction: "Register now",
  },
  signUp: {
    title: "Create Account",
    subtitle: "Join PlayFlash and start\nplaying today!",
    primary: "Sign Up",
    footerPrefix: "Already a member?",
    footerAction: "Sign in",
  },
};

function AuthBackground({ children }) {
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
      {children}
    </View>
  );
}

function Field({ right, style, ...inputProps }) {
  return (
    <View style={[S.field, style]}>
      <TextInput placeholderTextColor="#9CA3AF" style={S.fieldInput} {...inputProps} />
      {right}
    </View>
  );
}

function PrimaryButton({ label, onPress, disabled, loading }) {
  return (
    <TouchableOpacity
      onPress={onPress}
      disabled={disabled || loading}
      activeOpacity={0.88}
      style={[S.primaryBtn, disabled && { opacity: 0.55 }]}
    >
      {loading ? (
        <IosSpinner size={20} color="#081126" />
      ) : (
        <Text style={S.primaryText}>{label}</Text>
      )}
    </TouchableOpacity>
  );
}

function SocialTile({ onPress, loading, disabled, label, children }) {
  return (
    <TouchableOpacity
      onPress={onPress}
      disabled={disabled || loading}
      activeOpacity={0.8}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={S.socialTile}
    >
      {loading ? <IosSpinner size={18} color={TEXT_DARK} /> : children}
    </TouchableOpacity>
  );
}

/**
 * Login / Sign up — soft gradient, centered greeting, white inputs, social tiles.
 */
export default function AuthCredentialsForm({ initialMode = "signIn" }) {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams();
  const {
    backendUser,
    signInWithGoogle,
    signInWithApple,
    signInWithEmail,
    register,
    verifyOTP,
    resendOTP,
  } = useBackendAuth();

  const [mode, setMode] = useState(initialMode === "signUp" ? "signUp" : "signIn");
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [passwordNotSet, setPasswordNotSet] = useState(false);
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [appleLoading, setAppleLoading] = useState(false);
  const [resendLoading, setResendLoading] = useState(false);
  const [resendCooldown, setResendCooldown] = useState(0);
  const cooldownTimerRef = useRef(null);
  const [pendingVerification, setPendingVerification] = useState(false);
  const [code, setCode] = useState("");

  const { signIn, isAvailable: googleSignInAvailable } = useGoogleAuth();
  const { signIn: signInWithAppleNative, isAvailable: appleAvailable } = useAppleAuth();
  const authRedirectParams = getAuthRedirectParams(params.redirect);
  const redirectTarget = useMemo(
    () => parseRedirectParam(params.redirect),
    [params.redirect],
  );

  useEffect(() => () => {
    if (cooldownTimerRef.current) clearInterval(cooldownTimerRef.current);
  }, []);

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
      router.replace({
        pathname: redirectTarget.pathname,
        params: redirectTarget.params,
      });
      return;
    }
    router.replace("/(tabs)");
  }, [backendUser, params?.redirect, redirectTarget, router]);

  const switchMode = useCallback(
    (next) => {
      if (next === mode) return;
      setError("");
      setPendingVerification(false);
      setCode("");
      setMode(next);
      if (next === "signIn") {
        router.replace({ pathname: "/(auth)/sign-in", params: authRedirectParams });
      } else {
        router.replace({ pathname: "/(auth)/sign-up", params: authRedirectParams });
      }
    },
    [authRedirectParams, mode, router],
  );

  const handleGoogle = useCallback(async () => {
    setError("");
    setGoogleLoading(true);
    try {
      const result = await signIn();
      if (!result) return;
      await signInWithGoogle(result.googleIdToken);
      navigateAfterAuth();
    } catch (err) {
      const data = err?.response?.data;
      let msg;
      if (data?.errors?.length) {
        msg = data.errors.map((e) => e.message).join("\n");
      } else {
        msg =
          data?.message ||
          err?.message ||
          (mode === "signUp" ? "Google sign up failed. Try again." : "Google sign in failed. Try again.");
      }
      setError(msg);
    } finally {
      setGoogleLoading(false);
    }
  }, [mode, navigateAfterAuth, signIn, signInWithGoogle]);

  const handleApple = useCallback(async () => {
    setError("");
    setAppleLoading(true);
    try {
      const result = await signInWithAppleNative();
      if (!result) return;
      await signInWithApple(result);
      navigateAfterAuth();
    } catch (err) {
      const data = err?.response?.data;
      const msg =
        data?.message ||
        err?.message ||
        (mode === "signUp" ? "Apple sign up failed. Try again." : "Apple sign in failed. Try again.");
      setError(msg);
    } finally {
      setAppleLoading(false);
    }
  }, [mode, navigateAfterAuth, signInWithApple, signInWithAppleNative]);

  const handleSignIn = async () => {
    setError("");
    setPasswordNotSet(false);
    setLoading(true);
    try {
      await signInWithEmail(email.trim(), password);
      navigateAfterAuth();
    } catch (err) {
      const data = err?.response?.data;
      let msg;
      if (data?.code === "PASSWORD_NOT_SET") {
        setPasswordNotSet(true);
        msg = data.message;
      } else if (data?.errors?.length) {
        msg = data.errors.map((e) => e.message).join("\n");
      } else {
        msg = data?.message || err?.message || "Invalid email or password.";
      }
      setError(msg);
    } finally {
      setLoading(false);
    }
  };

  const handleSignUp = async () => {
    setError("");
    setLoading(true);
    try {
      await register(username.trim(), email.trim(), password);
      setPendingVerification(true);
    } catch (err) {
      const data = err?.response?.data;
      let msg;
      if (data?.errors?.length) {
        msg = data.errors.map((e) => e.message).join("\n");
      } else {
        msg = data?.message || err?.message || "Could not create account. Please try again.";
      }
      setError(msg);
    } finally {
      setLoading(false);
    }
  };

  const startCooldown = (seconds) => {
    setResendCooldown(seconds);
    if (cooldownTimerRef.current) clearInterval(cooldownTimerRef.current);
    cooldownTimerRef.current = setInterval(() => {
      setResendCooldown((prev) => {
        if (prev <= 1) {
          clearInterval(cooldownTimerRef.current);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
  };

  const handleVerify = async () => {
    setError("");
    setLoading(true);
    try {
      await verifyOTP(email.trim(), code.trim());
      navigateAfterAuth();
    } catch (err) {
      const msg =
        err?.response?.data?.message ||
        err?.message ||
        "Invalid verification code.";
      setError(msg);
    } finally {
      setLoading(false);
    }
  };

  const handleResend = async () => {
    if (resendLoading || resendCooldown > 0) return;
    setResendLoading(true);
    setError("");
    try {
      await resendOTP(email.trim());
      startCooldown(60);
    } catch (err) {
      const retryAfter = err?.response?.data?.retryAfter;
      if (retryAfter) {
        startCooldown(retryAfter);
      } else {
        setError("Could not resend code. Try again later.");
      }
    } finally {
      setResendLoading(false);
    }
  };

  const onComingSoon = (provider) => {
    try {
      showToast(`${provider} login coming soon`, "info");
    } catch {
      Alert.alert("Coming soon", `${provider} login will be available soon.`);
    }
  };

  const goBack = () => {
    if (pendingVerification) {
      setPendingVerification(false);
      setCode("");
      setError("");
      return;
    }
    if (router.canGoBack()) router.back();
    else router.replace({ pathname: "/(auth)/welcome", params: authRedirectParams });
  };

  const isSignIn = mode === "signIn";
  const copy = COPY[mode] || COPY.signIn;
  const primaryDisabled = isSignIn
    ? !email.trim() || !password
    : !email.trim() || !password || !username.trim();

  return (
    <AuthBackground>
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
          <View style={{ width: "100%", maxWidth: 420, alignSelf: "center", flex: 1 }}>
            {pendingVerification ? (
              <>
                <Text style={S.title}>Verify Email</Text>
                <Text style={S.subtitle}>
                  We sent a 6-digit code to{"\n"}
                  <Text style={{ color: TEXT_DARK, fontWeight: "700" }}>{email.trim()}</Text>
                </Text>

                <AuthErrorBanner message={error} />

                <Field
                  value={code}
                  onChangeText={(t) => {
                    setCode(t.replace(/\D/g, "").slice(0, 6));
                    if (error) setError("");
                  }}
                  placeholder="Enter 6-digit code"
                  keyboardType="number-pad"
                  maxLength={6}
                  autoFocus
                />

                <PrimaryButton
                  label="Verify Email"
                  onPress={handleVerify}
                  disabled={code.length < 6}
                  loading={loading}
                />

                <TouchableOpacity
                  onPress={handleResend}
                  disabled={resendLoading || resendCooldown > 0}
                  style={{ alignItems: "center", marginTop: 22 }}
                >
                  {resendLoading ? (
                    <IosSpinner size={16} color={BRAND_GREEN} />
                  ) : resendCooldown > 0 ? (
                    <Text style={S.footerText}>
                      Resend in <Text style={{ fontWeight: "800" }}>{resendCooldown}s</Text>
                    </Text>
                  ) : (
                    <Text style={S.footerText}>
                      Didn&apos;t receive a code? <Text style={S.footerLink}>Resend</Text>
                    </Text>
                  )}
                </TouchableOpacity>
              </>
            ) : (
              <>
                <Text style={S.title}>{copy.title}</Text>
                <Text style={S.subtitle}>{copy.subtitle}</Text>

                <AuthErrorBanner message={error} />
                {isSignIn && passwordNotSet ? (
                  <TouchableOpacity
                    onPress={() => {
                      setPasswordNotSet(false);
                      setError("");
                      router.push({
                        pathname: "/(auth)/forgot-password",
                        params: { ...authRedirectParams, email: email.trim() },
                      });
                    }}
                    activeOpacity={0.85}
                    style={{
                      alignSelf: "flex-start",
                      marginTop: -6,
                      marginBottom: 14,
                      paddingVertical: 8,
                      paddingHorizontal: 14,
                      borderRadius: 999,
                      backgroundColor: "#111827",
                    }}
                  >
                    <Text style={{ color: "#FFFFFF", fontWeight: "700", fontSize: 13 }}>
                      Set password
                    </Text>
                  </TouchableOpacity>
                ) : null}

                {!isSignIn ? (
                  <Field
                    value={username}
                    onChangeText={(t) => {
                      setUsername(t);
                      if (error) setError("");
                    }}
                    placeholder="Enter username"
                    autoCapitalize="none"
                    autoCorrect={false}
                  />
                ) : null}

                <Field
                  value={email}
                  onChangeText={(t) => {
                    setEmail(t);
                    if (error) setError("");
                  }}
                  placeholder="Enter email"
                  keyboardType="email-address"
                  autoCapitalize="none"
                  autoCorrect={false}
                />

                <Field
                  value={password}
                  onChangeText={(t) => {
                    setPassword(t);
                    if (error) setError("");
                  }}
                  placeholder="Password"
                  secureTextEntry={!showPassword}
                  autoCapitalize="none"
                  returnKeyType="done"
                  onSubmitEditing={
                    primaryDisabled ? undefined : isSignIn ? handleSignIn : handleSignUp
                  }
                  right={
                    <TouchableOpacity
                      onPress={() => setShowPassword((v) => !v)}
                      hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                    >
                      <Ionicons
                        name={showPassword ? "eye-outline" : "eye-off-outline"}
                        size={20}
                        color="#9CA3AF"
                      />
                    </TouchableOpacity>
                  }
                />

                {isSignIn ? (
                  <TouchableOpacity
                    onPress={() =>
                      router.push({
                        pathname: "/(auth)/forgot-password",
                        params: authRedirectParams,
                      })
                    }
                    style={{ alignSelf: "flex-end", marginTop: 2, marginBottom: 26 }}
                  >
                    <Text style={{ color: "#4B5563", fontWeight: "600", fontSize: 13 }}>
                      Recovery Password
                    </Text>
                  </TouchableOpacity>
                ) : (
                  <View style={{ height: 14 }} />
                )}

                <PrimaryButton
                  label={copy.primary}
                  onPress={isSignIn ? handleSignIn : handleSignUp}
                  disabled={primaryDisabled}
                  loading={loading}
                />

                <View style={S.dividerRow}>
                  <View style={S.dividerLine} />
                  <Text style={S.dividerText}>Or continue with</Text>
                  <View style={S.dividerLine} />
                </View>

                <View style={S.socialRow}>
                  <SocialTile
                    label="Continue with Google"
                    onPress={googleSignInAvailable ? handleGoogle : () => onComingSoon("Google")}
                    loading={googleLoading}
                  >
                    <GoogleMark size={24} />
                  </SocialTile>

                  {appleAvailable ? (
                    <SocialTile
                      label="Continue with Apple"
                      onPress={handleApple}
                      loading={appleLoading}
                    >
                      <Ionicons name="logo-apple" size={26} color={TEXT_DARK} />
                    </SocialTile>
                  ) : null}

                  <SocialTile
                    label="Continue with mobile number"
                    onPress={() =>
                      router.push({ pathname: "/(auth)/phone", params: authRedirectParams })
                    }
                  >
                    <Ionicons name="call" size={23} color={BRAND_GREEN} />
                  </SocialTile>
                </View>

                <View style={{ flex: 1, minHeight: 28 }} />

                <TouchableOpacity
                  onPress={() => switchMode(isSignIn ? "signUp" : "signIn")}
                  style={{ alignItems: "center", paddingVertical: 6 }}
                >
                  <Text style={S.footerText}>
                    {copy.footerPrefix} <Text style={S.footerLink}>{copy.footerAction}</Text>
                  </Text>
                </TouchableOpacity>
              </>
            )}
          </View>
        </View>
      </KeyboardAwareScreen>
    </AuthBackground>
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
    fontSize: 16,
    lineHeight: 24,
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
    paddingHorizontal: 20,
    marginBottom: 16,
    ...softShadow,
  },
  fieldInput: {
    flex: 1,
    fontSize: 15,
    color: TEXT_DARK,
    fontWeight: "500",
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
    color: "#081126",
    fontSize: 17,
    fontFamily: fonts.oswaldBold,
    letterSpacing: 0.5,
  },
  dividerRow: {
    flexDirection: "row",
    alignItems: "center",
    marginTop: 36,
    marginBottom: 28,
    gap: 14,
    paddingHorizontal: 12,
  },
  dividerLine: {
    flex: 1,
    height: 1,
    backgroundColor: "#D1D5DB",
  },
  dividerText: {
    fontSize: 13,
    color: "#4B5563",
    fontWeight: "500",
  },
  socialRow: {
    flexDirection: "row",
    justifyContent: "center",
    gap: 16,
  },
  socialTile: {
    flex: 1,
    maxWidth: 96,
    height: 58,
    borderRadius: 14,
    backgroundColor: "transparent",
    borderWidth: 1.5,
    borderColor: "#FFFFFF",
    alignItems: "center",
    justifyContent: "center",
  },
  footerText: {
    fontSize: 14,
    color: TEXT_DARK,
    fontWeight: "500",
    textAlign: "center",
  },
  footerLink: {
    color: LINK_GREEN,
    fontWeight: "700",
  },
});
