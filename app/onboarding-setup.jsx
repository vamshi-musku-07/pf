import { Ionicons } from "@expo/vector-icons";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { StatusBar } from "expo-status-bar";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  KeyboardAvoidingView,
  Platform,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useBackendAuth } from "@/context/BackendAuthContext";
import { updateProfileAPI } from "@/services/ProfileApi";
import { parseRedirectParam } from "@/lib/authRedirect";
import { fonts } from "@/constants/typography";
import { IosSpinner } from "@/components/posts/CourtGameJoinSheet";

const APP_GREEN = "#9AEA62";
const APP_GREEN_DARK = "#00B665";

const GENDER_OPTIONS = [
  { key: "female", label: "Female" },
  { key: "male", label: "Male" },
  { key: "other", label: "Other" },
  { key: "prefer_not_to_say", label: "Prefer not to say" },
];

const LOADING_STEPS = [
  "Personalizing your profile...",
  "Finding courts and teams near you...",
  "Matching you with games and players nearby...",
];

export const onboardingKeyForUser = (userId) =>
  `onboarding_done_v1:${String(userId || "anon")}`;

export default function OnboardingSetupScreen() {
  const router = useRouter();
  const params = useLocalSearchParams();
  const { backendUser } = useBackendAuth();
  const userId = String(backendUser?._id || backendUser?.id || backendUser?.userId || "");
  const initialName = String(
    backendUser?.fullname || backendUser?.name || "",
  ).trim();

  const [step, setStep] = useState(0); // 0 = name, 1 = gender, 2 = loading
  const [name, setName] = useState(initialName);
  const [gender, setGender] = useState("");
  const [completedIdx, setCompletedIdx] = useState(-1);
  const [checking, setChecking] = useState(true);
  const finishedRef = useRef(false);

  const redirectTarget = useMemo(
    () => parseRedirectParam(params?.redirect),
    [params?.redirect],
  );

  useEffect(() => {
    if (!userId) return;
    let alive = true;
    AsyncStorage.getItem(onboardingKeyForUser(userId))
      .then((done) => {
        if (!alive) return;
        if (done === "1") {
          if (redirectTarget?.pathname) {
            router.replace({ pathname: redirectTarget.pathname, params: redirectTarget.params });
          } else {
            router.replace("/(tabs)");
          }
          return;
        }
        setChecking(false);
      })
      .catch(() => alive && setChecking(false));
    return () => {
      alive = false;
    };
  }, [userId, redirectTarget, router]);

  useEffect(() => {
    if (initialName && !name) setName(initialName);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialName]);

  const progress = step === 0 ? 0.35 : step === 1 ? 0.7 : 1;

  useEffect(() => {
    if (step !== 2 || finishedRef.current) return;
    finishedRef.current = true;

    let alive = true;
    const trimmedName = name.trim();

    // Persist profile in background (non-fatal)
    (async () => {
      try {
        const payload = {};
        if (trimmedName) {
          payload.fullname = trimmedName;
          payload.name = trimmedName;
        }
        if (gender) payload.gender = gender;
        if (Object.keys(payload).length > 0) {
          await updateProfileAPI(payload);
        }
      } catch {
        // non-fatal — continue into the app
      }
      try {
        await AsyncStorage.setItem(onboardingKeyForUser(userId), "1");
      } catch {
        /* ignore */
      }
    })();

    const t1 = setTimeout(() => alive && setCompletedIdx(0), 650);
    const t2 = setTimeout(() => alive && setCompletedIdx(1), 1300);
    const t3 = setTimeout(() => alive && setCompletedIdx(2), 1950);
    const tDone = setTimeout(() => {
      if (!alive) return;
      if (redirectTarget?.pathname) {
        router.replace({
          pathname: redirectTarget.pathname,
          params: redirectTarget.params,
        });
      } else {
        router.replace("/(tabs)");
      }
    }, 2550);

    return () => {
      alive = false;
      clearTimeout(t1);
      clearTimeout(t2);
      clearTimeout(t3);
      clearTimeout(tDone);
    };
  }, [step, name, gender, userId, redirectTarget, router]);

  const canContinue = step === 0 ? name.trim().length >= 2 : Boolean(gender);

  if (checking) {
    return (
      <View style={{ flex: 1, backgroundColor: "#FFFFFF", alignItems: "center", justifyContent: "center" }}>
        <StatusBar style="dark" />
        <IosSpinner size={30} color={APP_GREEN_DARK} />
      </View>
    );
  }

  const handleNext = () => {
    if (!canContinue) return;
    if (step === 0) {
      setStep(1);
    } else if (step === 1) {
      setStep(2);
    }
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: "#FFFFFF" }} edges={["top", "bottom"]}>
      <StatusBar style="dark" />
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        {/* Top Bar: Back Button + Progress Bar */}
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            paddingHorizontal: 20,
            paddingTop: 10,
            paddingBottom: 16,
            gap: 14,
          }}
        >
          {step === 1 ? (
            <TouchableOpacity
              onPress={() => setStep(0)}
              activeOpacity={0.8}
              style={{
                width: 38,
                height: 38,
                borderRadius: 19,
                backgroundColor: "#F3F4F6",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <Ionicons name="chevron-back" size={22} color="#111827" />
            </TouchableOpacity>
          ) : step === 0 ? (
            <View style={{ width: 38, height: 38 }} />
          ) : null}

          <View
            style={{
              flex: 1,
              height: 6,
              borderRadius: 999,
              backgroundColor: "#E5E7EB",
              overflow: "hidden",
            }}
          >
            <View
              style={{
                width: `${Math.round(progress * 100)}%`,
                height: "100%",
                borderRadius: 999,
                backgroundColor: APP_GREEN,
              }}
            />
          </View>

          {step < 2 ? <View style={{ width: 38 }} /> : null}
        </View>

        {step === 0 ? (
          /* Step 1: Name */
          <View style={{ flex: 1, paddingHorizontal: 24, paddingTop: 12 }}>
            <Text
              style={{
                fontSize: 32,
                fontFamily: fonts.jakarta,
                color: "#0B1324",
                letterSpacing: -0.8,
              }}
            >
              What&apos;s your name?
            </Text>
            <Text
              style={{
                fontSize: 15,
                lineHeight: 22,
                fontFamily: fonts.medium,
                color: "#6B7280",
                marginTop: 8,
                marginBottom: 28,
              }}
            >
              This is how teammates and hosts will see you on PlayFlash.
            </Text>

            <TextInput
              value={name}
              onChangeText={setName}
              placeholder="Enter your full name"
              placeholderTextColor="#9CA3AF"
              autoCapitalize="words"
              autoFocus
              returnKeyType="next"
              onSubmitEditing={handleNext}
              style={{
                backgroundColor: "#F9FAFB",
                borderWidth: 1.5,
                borderColor: name.trim().length >= 2 ? APP_GREEN_DARK : "#E5E7EB",
                borderRadius: 20,
                paddingHorizontal: 18,
                height: 58,
                fontSize: 16,
                fontFamily: fonts.semiBold,
                color: "#0B1324",
              }}
            />
          </View>
        ) : step === 1 ? (
          /* Step 2: Gender */
          <View style={{ flex: 1, paddingHorizontal: 24, paddingTop: 12 }}>
            <Text
              style={{
                fontSize: 32,
                fontFamily: fonts.jakarta,
                color: "#0B1324",
                letterSpacing: -0.8,
              }}
            >
              What&apos;s your gender?
            </Text>
            <Text
              style={{
                fontSize: 15,
                lineHeight: 22,
                fontFamily: fonts.medium,
                color: "#6B7280",
                marginTop: 8,
                marginBottom: 26,
              }}
            >
              Your gender helps us suggest games and teams that are right for you. It won&apos;t be shared with anyone.
            </Text>

            <View style={{ gap: 12 }}>
              {GENDER_OPTIONS.map((opt) => {
                const selected = gender === opt.key;
                return (
                  <TouchableOpacity
                    key={opt.key}
                    onPress={() => setGender(opt.key)}
                    activeOpacity={0.85}
                    style={{
                      flexDirection: "row",
                      alignItems: "center",
                      gap: 14,
                      paddingHorizontal: 20,
                      height: 60,
                      borderRadius: 22,
                      backgroundColor: selected ? "#F0FDE8" : "#F9FAFB",
                      borderWidth: 1.5,
                      borderColor: selected ? APP_GREEN_DARK : "#E5E7EB",
                    }}
                  >
                    <View
                      style={{
                        width: 22,
                        height: 22,
                        borderRadius: 11,
                        borderWidth: selected ? 6 : 1.5,
                        borderColor: selected ? APP_GREEN_DARK : "#D1D5DB",
                        backgroundColor: "#FFFFFF",
                      }}
                    />
                    <Text
                      style={{
                        fontSize: 16,
                        fontFamily: selected ? fonts.bold : fonts.medium,
                        color: "#0B1324",
                      }}
                    >
                      {opt.label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>
        ) : (
          /* Step 3: Loading / Setup Screen */
          <View
            style={{
              flex: 1,
              alignItems: "center",
              paddingHorizontal: 28,
              paddingTop: 56,
            }}
          >
            <View style={{ marginBottom: 26 }}>
              <IosSpinner size={36} color={APP_GREEN_DARK} />
            </View>

            <Text
              style={{
                fontSize: 32,
                fontFamily: fonts.jakarta,
                color: "#0B1324",
                textAlign: "center",
                lineHeight: 40,
                letterSpacing: -0.8,
              }}
            >
              Thanks!{"\n"}Just a second...
            </Text>

            <Text
              style={{
                fontSize: 15,
                fontFamily: fonts.medium,
                color: "#6B7280",
                textAlign: "center",
                marginTop: 10,
                marginBottom: 34,
              }}
            >
              We&apos;re finding the best PlayFlash games for you...
            </Text>

            <View style={{ gap: 18, alignSelf: "center", width: "100%", maxWidth: 320 }}>
              {LOADING_STEPS.map((label, idx) => {
                const done = idx <= completedIdx;
                return (
                  <View
                    key={label}
                    style={{ flexDirection: "row", alignItems: "center", gap: 12 }}
                  >
                    {done ? (
                      <Ionicons name="checkmark-circle" size={20} color={APP_GREEN_DARK} />
                    ) : idx === completedIdx + 1 ? (
                      <IosSpinner size={18} color={APP_GREEN_DARK} />
                    ) : (
                      <View
                        style={{
                          width: 18,
                          height: 18,
                          borderRadius: 9,
                          borderWidth: 1.5,
                          borderColor: "#D1D5DB",
                        }}
                      />
                    )}
                    <Text
                      style={{
                        fontSize: 14.5,
                        fontFamily: done ? fonts.bold : fonts.medium,
                        color: done ? "#0B1324" : "#6B7280",
                      }}
                    >
                      {label}
                    </Text>
                  </View>
                );
              })}
            </View>
          </View>
        )}

        {/* Bottom Next Button (steps 0 & 1) */}
        {step < 2 ? (
          <View style={{ paddingHorizontal: 24, paddingBottom: 16, paddingTop: 12 }}>
            <TouchableOpacity
              onPress={handleNext}
              disabled={!canContinue}
              activeOpacity={0.88}
              style={{
                height: 54,
                borderRadius: 999,
                backgroundColor: canContinue ? APP_GREEN : "#E5E7EB",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <Text
                style={{
                  fontSize: 17,
                  fontFamily: fonts.oswaldBold,
                  color: canContinue ? "#081126" : "#9CA3AF",
                  letterSpacing: 0.4,
                }}
              >
                Next
              </Text>
            </TouchableOpacity>
          </View>
        ) : null}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
