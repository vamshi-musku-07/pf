import { Ionicons } from "@expo/vector-icons";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useLocalSearchParams, useRouter } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  BackHandler,
  Image,
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import BirthdayFields, { birthdayError, birthdayValue, EMPTY_BIRTHDAY } from "@/components/onboarding/BirthdayFields";
import PlayingAreaPicker from "@/components/onboarding/PlayingAreaPicker";
import ProfilePhotoPicker from "@/components/onboarding/ProfilePhotoPicker";
import SportsPicker from "@/components/onboarding/SportsPicker";
import { playerIdentity } from "@/components/onboarding/activation/player";
import { GENDER_OPTIONS, GOAL_OPTIONS, MATCHMAKING_OPTIONS } from "@/constants/onboarding";
import { fonts } from "@/constants/typography";
import { useBackendAuth } from "@/context/BackendAuthContext";
import { parseRedirectParam } from "@/lib/authRedirect";
import { ageFromDateOfBirth } from "@/lib/profileDetails";
import { buildPresetImagePayload, buildProfileImagePayload } from "@/lib/profileImageUpload";
import { getProfileAPI, updateProfileAPI, uploadProfilePictureAPI } from "@/services/ProfileApi";

const STEPS = [
  {
    title: "What’s your name?",
    description: "This is how teammates and hosts will see you on PlayFlash.",
  },
  {
    title: "Add a profile photo",
    description: "Help teammates and hosts recognise you. You can change it anytime.",
  },
  {
    title: "What’s your gender?",
    description: "This helps us suggest relevant games and teams. Your choice stays private.",
  },
  {
    title: "When’s your birthday?",
    description: "Enter your date of birth. It’s private and helps us confirm your age.",
    image: require("../assets/onboarding/birthday.png"),
  },
  {
    title: "What are you here for?",
    description: "Choose all the ways you want to use PlayFlash.",
    image: require("../assets/onboarding/goals.png"),
  },
  {
    title: "Where do you play?",
    description: "Use your current location or choose your preferred playing area.",
  },
  {
    title: "Enable matchmaking",
    description: "Choose how other players and teams can discover you.",
  },
  {
    title: "Which sports do you play?",
    description: "Select all that apply.",
  },
];

const nameFrom = (user) => String(user?.fullname || user?.name || "").trim();
const toggle = (list, value) => list.includes(value)
  ? list.filter((item) => item !== value)
  : [...list, value];
const matchesSelection = (saved, selected) => Array.isArray(saved)
  && saved.length === selected.length && selected.every((item) => saved.includes(item));

// A failed photo upload never blocks onboarding; the profile falls back to the default picture.
async function uploadOnboardingPhoto(photo) {
  if (!photo) return {};
  if (photo.existing) return { uploaded: photo.uri, display: photo.uri };
  try {
    let payload;
    let display = photo.uri;
    if (photo.assetModule) {
      const preset = await buildPresetImagePayload(photo.assetModule);
      payload = preset.payload;
      display = preset.uri;
    } else {
      payload = await buildProfileImagePayload({ uri: photo.uri, mimeType: photo.mimeType });
    }
    const res = await uploadProfilePictureAPI(payload.file, payload.mimetype);
    const url = res?.data?.profilePicture || null;
    return { uploaded: url, display: url || display };
  } catch {
    return { display: photo.uri || null };
  }
}

export const onboardingKeyForUser = (userId) =>
  `onboarding_done_v1:${String(userId || "anon")}`;

function Choice({ option, selected, onPress, type = "checkbox", fullWidth = false }) {
  return (
    <Pressable
      accessibilityRole={type}
      accessibilityLabel={option.label}
      accessibilityState={{ checked: selected }}
      onPress={onPress}
      style={({ pressed }) => [
        styles.choice,
        option.icon && !fullWidth && styles.goalCard,
        selected && styles.choiceSelected,
        pressed && styles.pressed,
      ]}
    >
      {option.icon ? (
        <View style={styles.goalIcon}>
          <Ionicons name={option.icon} size={19} color="#38592E" />
        </View>
      ) : null}
      <Text style={styles.choiceLabel}>{option.label}</Text>
      <View style={[
        styles.check,
        type === "radio" && styles.radio,
        selected && styles.checkSelected,
      ]}>
        {selected ? <Ionicons name="checkmark" size={13} color="#FFFFFF" /> : null}
      </View>
    </Pressable>
  );
}

export default function OnboardingSetupScreen() {
  const router = useRouter();
  const { redirect } = useLocalSearchParams();
  const { backendUser, updateBackendUser } = useBackendAuth();
  const userId = String(backendUser?._id || backendUser?.id || backendUser?.userId || "");
  const [step, setStep] = useState(0);
  const [name, setName] = useState(() => nameFrom(backendUser));
  const [photo, setPhoto] = useState(null);
  const [gender, setGender] = useState("");
  const [birthday, setBirthday] = useState(EMPTY_BIRTHDAY);
  const [goals, setGoals] = useState([]);
  // An empty array records an explicit choice to play no sports.
  const [sports, setSports] = useState(null);
  const [showAllSports, setShowAllSports] = useState(false);
  const [location, setLocation] = useState(() => String(backendUser?.location || "").trim());
  // An empty array records an explicit choice to stay non-discoverable.
  const [matchmaking, setMatchmaking] = useState(null);
  const [checking, setChecking] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");
  const saveInFlight = useRef(false);
  const [activated, setActivated] = useState(null);
  const artwork = useRef(null);
  const lastStep = step === STEPS.length - 1;

  useEffect(() => {
    if (lastStep && !artwork.current) {
      const { preloadActivation } = require("@/components/onboarding/activation/art");
      artwork.current = preloadActivation();
    }
  }, [lastStep]);

  const leaveOnboarding = useCallback(() => {
    const target = parseRedirectParam(redirect);
    router.replace(target?.pathname
      ? { pathname: target.pathname, params: target.params }
      : "/(tabs)");
  }, [redirect, router]);

  useEffect(() => {
    if (!userId || activated || saveInFlight.current) return;
    let active = true;
    const key = onboardingKeyForUser(userId);

    async function loadProgress() {
      const done = await AsyncStorage.getItem(key).catch(() => null);
      if (!active) return;
      if (done === "1") {
        leaveOnboarding();
        return;
      }

      const { data: profile } = await getProfileAPI().catch(() => ({}));
      if (!active) return;
      if (profile?.dateOfBirth && profile.gender && profile.onboardingGoals?.length
        && Array.isArray(profile.sportsPlayed)) {
        await AsyncStorage.setItem(key, "1").catch(() => {});
        if (active) leaveOnboarding();
        return;
      }

      setName((current) => nameFrom(profile) || current);
      if (profile?.profilePicture) setPhoto({ uri: profile.profilePicture, existing: true });
      if (profile?.gender) setGender(profile.gender);
      if (profile?.dateOfBirth) {
        const [year, month, day] = profile.dateOfBirth.split("-");
        setBirthday({ day, month, year });
      }
      if (profile?.onboardingGoals) setGoals(profile.onboardingGoals);
      if (Array.isArray(profile?.sportsPlayed)) setSports(profile.sportsPlayed);
      if (profile?.location) setLocation(String(profile.location).trim());
      if (Array.isArray(profile?.matchmakingPreferences)) setMatchmaking(profile.matchmakingPreferences);
      setChecking(false);
    }

    void loadProgress();
    return () => { active = false; };
  }, [activated, leaveOnboarding, userId]);

  const goBack = useCallback(() => {
    if (saveInFlight.current) return;
    Keyboard.dismiss();
    setSaveError("");
    setStep((current) => Math.max(0, current - 1));
  }, []);

  useEffect(() => {
    if (Platform.OS !== "android" || step === 0) return;
    const subscription = BackHandler.addEventListener("hardwareBackPress", () => {
      goBack();
      return true;
    });
    return () => subscription.remove();
  }, [goBack, step]);

  const canContinue = [
    name.trim().length >= 2,
    Boolean(photo),
    Boolean(gender),
    Boolean(birthday.day && birthday.month && birthday.year.length === 4 && !birthdayError(birthday)),
    goals.length > 0,
    location.trim().length >= 2,
    matchmaking !== null,
    sports !== null,
  ][step];

  const next = async () => {
    if (!canContinue || saveInFlight.current) return;
    Keyboard.dismiss();
    if (!lastStep) {
      setStep(step + 1);
      return;
    }

    const dateOfBirth = birthdayValue(birthday);
    const age = ageFromDateOfBirth(dateOfBirth);
    const trimmedLocation = location.trim();
    const payload = {
      fullname: name.trim(),
      gender,
      dateOfBirth,
      onboardingGoals: goals,
      sportsPlayed: sports,
      matchmakingPreferences: matchmaking || [],
      ...(trimmedLocation ? { location: trimmedLocation } : {}),
      ...(age != null ? { age } : {}),
    };
    saveInFlight.current = true;
    setSaving(true);
    setSaveError("");
    let profile;
    try {
      const response = await updateProfileAPI(payload);
      profile = response.data;
      if (response.success === false || profile?.fullname !== payload.fullname || profile.gender !== gender
        || profile.dateOfBirth !== payload.dateOfBirth
        || !matchesSelection(profile.onboardingGoals, goals)
        || !matchesSelection(profile.sportsPlayed, sports)) {
        throw new Error("Profile save was not confirmed");
      }
    } catch (error) {
      setSaveError(error?.response?.status === 400
        ? error.response.data?.message || "Check your details and try again."
        : "We couldn’t save your profile. Please try again.");
      saveInFlight.current = false;
      setSaving(false);
      return;
    }

    const picture = await uploadOnboardingPhoto(photo);
    const savedPicture = picture.uploaded || profile?.profilePicture || null;

    setActivated(playerIdentity({ ...profile, profilePicture: picture.display || savedPicture }, backendUser));
    void Promise.allSettled([
      AsyncStorage.setItem(onboardingKeyForUser(userId), "1"),
      updateBackendUser({
        ...backendUser,
        fullname: payload.fullname,
        name: payload.fullname,
        location: profile?.location ?? (trimmedLocation || backendUser?.location),
        gender: profile?.gender ?? gender,
        dateOfBirth: profile?.dateOfBirth ?? dateOfBirth,
        onboardingGoals: profile?.onboardingGoals ?? goals,
        sportsPlayed: profile?.sportsPlayed ?? sports,
        matchmakingPreferences: profile?.matchmakingPreferences ?? (matchmaking || []),
        age: profile?.age ?? age ?? backendUser?.age,
        profilePicture: savedPicture,
        profileImage: savedPicture,
      }),
    ]);
  };

  const skipPhoto = () => {
    if (saveInFlight.current) return;
    setPhoto(null);
    setStep(2);
  };

  if (activated) {
    const PlayerActivation = require("@/components/onboarding/activation/PlayerActivation").default;
    return (
      <PlayerActivation
        player={activated}
        artwork={artwork.current}
        onFindMatch={() => router.replace({ pathname: "/(tabs)/posts", params: { gamesOnly: "1" } })}
        onExplore={() => router.replace("/(tabs)")}
        onOpenLink={parseRedirectParam(redirect) ? leaveOnboarding : undefined}
      />
    );
  }

  if (checking) {
    return (
      <View style={styles.loading}>
        <StatusBar style="dark" />
        <ActivityIndicator accessibilityLabel="Loading profile" size="large" color="#467C32" />
      </View>
    );
  }

  const page = STEPS[step];
  const noSports = sports?.length === 0;
  const noMatchmaking = matchmaking?.length === 0;

  return (
    <SafeAreaView style={styles.screen} edges={["top", "bottom"]}>
      <StatusBar style="dark" />
      <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <View style={[styles.column, styles.topBar]}>
          {step > 0 ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Previous step"
              accessibilityState={{ disabled: saving }}
              disabled={saving}
              onPress={goBack}
              style={styles.back}
            >
              <Ionicons name="chevron-back" size={21} color="#1B2C1D" />
            </Pressable>
          ) : <View style={styles.backPlaceholder} />}

          <View
            accessible
            accessibilityRole="progressbar"
            accessibilityValue={{ min: 0, max: STEPS.length, now: step + 1 }}
            style={styles.progress}
          >
            {STEPS.map(({ title }, index) => (
              <View key={title} style={[styles.segment, index <= step && styles.segmentFilled]} />
            ))}
          </View>
          <Text style={styles.stepCount}>{step + 1}/{STEPS.length}</Text>
        </View>

        <ScrollView key={step} keyboardShouldPersistTaps="handled" style={styles.screen}>
          <View style={[styles.column, styles.content]}>
            <View style={styles.intro}>
              <View style={styles.introCopy}>
                <Text accessibilityRole="header" style={styles.title}>{page.title}</Text>
                <Text style={styles.description}>{page.description}</Text>
              </View>
              {page.image ? (
                <Image accessible={false} source={page.image} resizeMode="contain" style={styles.hero} />
              ) : null}
            </View>

            {step === 0 && (
              <TextInput
                accessibilityLabel="Full name"
                autoComplete="name"
                autoCapitalize="words"
                autoFocus
                value={name}
                onChangeText={setName}
                placeholder="Enter your full name"
                placeholderTextColor="#647067"
                returnKeyType="next"
                onSubmitEditing={next}
                style={styles.nameInput}
              />
            )}

            {step === 1 && <ProfilePhotoPicker value={photo} onChange={setPhoto} disabled={saving} />}

            {step === 2 && (
              <View style={styles.options}>
                {GENDER_OPTIONS.map((option) => (
                  <Choice key={option.key} type="radio" option={option} selected={gender === option.key} onPress={() => setGender(option.key)} />
                ))}
              </View>
            )}

            {step === 3 && <BirthdayFields value={birthday} onChange={setBirthday} />}

            {step === 4 && (
              <View style={styles.grid}>
                {GOAL_OPTIONS.map((option) => (
                  <Choice key={option.key} option={option} selected={goals.includes(option.key)} onPress={() => setGoals((current) => toggle(current, option.key))} />
                ))}
              </View>
            )}

            {step === 5 && (
              <PlayingAreaPicker
                value={location}
                onChange={setLocation}
                disabled={saving}
                onSubmitEditing={next}
              />
            )}

            {step === 6 && (
              <View style={styles.options}>
                {MATCHMAKING_OPTIONS.map((option) => (
                  <Choice
                    key={option.key}
                    option={option}
                    fullWidth
                    selected={Boolean(matchmaking?.includes(option.key))}
                    onPress={() => {
                      setSaveError("");
                      setMatchmaking((current) => {
                        const selected = toggle(current || [], option.key);
                        return selected.length ? selected : null;
                      });
                    }}
                  />
                ))}
              </View>
            )}

            {step === 7 && (
              <SportsPicker
                selectedSports={sports}
                expanded={showAllSports}
                disabled={saving}
                onToggleExpanded={() => setShowAllSports((current) => !current)}
                onToggleSport={(key) => {
                  setSaveError("");
                  setSports((current) => {
                    const selected = toggle(current || [], key);
                    return selected.length ? selected : null;
                  });
                }}
              />
            )}
          </View>
        </ScrollView>

        <View style={[styles.column, styles.footer]}>
          {step === 6 && (
            <View style={styles.selectionSummary}>
              <Text accessibilityLiveRegion="polite" style={styles.selectionCount}>
                {`${matchmaking?.length ?? 0} selected`}
              </Text>
              <Pressable
                accessibilityRole="checkbox"
                accessibilityLabel="Not right now"
                aria-checked={noMatchmaking}
                disabled={saving}
                onPress={() => {
                  setSaveError("");
                  setMatchmaking((current) => current?.length === 0 ? null : []);
                }}
                style={({ pressed }) => [styles.noSports, pressed && styles.pressed]}
              >
                <View style={[styles.check, noMatchmaking && styles.checkSelected]}>
                  {noMatchmaking && <Ionicons name="checkmark" size={13} color="#FFFFFF" />}
                </View>
                <Text style={styles.noSportsLabel}>Not right now</Text>
              </Pressable>
            </View>
          )}
          {step === 7 && (
            <View style={styles.selectionSummary}>
              <Text accessibilityLiveRegion="polite" style={styles.selectionCount}>
                {`${sports?.length ?? 0} selected`}
              </Text>
              <Pressable
                accessibilityRole="checkbox"
                accessibilityLabel="I don’t play a sport"
                aria-checked={noSports}
                disabled={saving}
                onPress={() => {
                  setSaveError("");
                  setSports((current) => current?.length === 0 ? null : []);
                }}
                style={({ pressed }) => [styles.noSports, pressed && styles.pressed]}
              >
                <View style={[styles.check, noSports && styles.checkSelected]}>
                  {noSports && <Ionicons name="checkmark" size={13} color="#FFFFFF" />}
                </View>
                <Text style={styles.noSportsLabel}>I don’t play a sport</Text>
              </Pressable>
            </View>
          )}
          {!!saveError && <Text accessibilityRole="alert" style={styles.saveError}>{saveError}</Text>}
          {step === 1 && !photo && (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Skip adding a profile photo"
              onPress={skipPhoto}
              style={({ pressed }) => [styles.skip, pressed && styles.pressed]}
            >
              <Text style={styles.skipLabel}>Skip for now</Text>
            </Pressable>
          )}
          {step === 5 && !location.trim() && (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Skip setting playing area"
              onPress={() => {
                if (saveInFlight.current) return;
                setStep(6);
              }}
              style={({ pressed }) => [styles.skip, pressed && styles.pressed]}
            >
              <Text style={styles.skipLabel}>Skip for now</Text>
            </Pressable>
          )}
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ disabled: !canContinue || saving, busy: saving }}
            disabled={!canContinue || saving}
            onPress={next}
            style={({ pressed }) => [styles.next, !canContinue && styles.nextDisabled, pressed && styles.pressed]}
          >
            {saving ? <ActivityIndicator color="#203B1C" size="small" /> : null}
            <Text style={[styles.nextLabel, !canContinue && styles.nextLabelDisabled]}>
              {saving ? "Saving profile…" : lastStep ? "Finish setup" : "Continue"}
            </Text>
            {!saving ? <Ionicons name="arrow-forward" size={18} color={canContinue ? "#203B1C" : "#637065"} /> : null}
          </Pressable>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#FFFFFF" },
  loading: { flex: 1, backgroundColor: "#FFFFFF", alignItems: "center", justifyContent: "center" },
  column: { width: "100%", maxWidth: 520, alignSelf: "center", paddingHorizontal: 22 },
  topBar: { flexDirection: "row", alignItems: "center", gap: 12, paddingTop: 8, paddingBottom: 12 },
  backPlaceholder: { width: 44, height: 44 },
  back: { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center", backgroundColor: "#F2F5EF" },
  progress: { flex: 1, flexDirection: "row", gap: 5 },
  segment: { flex: 1, height: 5, borderRadius: 3, backgroundColor: "#E6ECE3" },
  segmentFilled: { backgroundColor: "#68AE45" },
  stepCount: { color: "#6B7280", fontFamily: fonts.oswaldMedium, fontSize: 13 },
  content: { paddingTop: 8, paddingBottom: 18 },
  intro: { flexDirection: "row", alignItems: "center", gap: 10, marginBottom: 24 },
  introCopy: { flex: 1 },
  title: { color: "#081126", fontFamily: fonts.jakarta, fontSize: 34, lineHeight: 40, letterSpacing: -0.8 },
  description: { color: "#6B7280", fontFamily: fonts.medium, fontSize: 16, lineHeight: 24, marginTop: 8 },
  hero: { width: "28%", maxWidth: 122, aspectRatio: 1 },
  nameInput: {
    minHeight: 56, paddingHorizontal: 16, borderRadius: 15, borderWidth: 1,
    borderColor: "#D8E0D7", backgroundColor: "#F6F8F5",
    color: "#081126", fontFamily: fonts.medium, fontSize: 16,
  },
  options: { gap: 10 },
  grid: { flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", rowGap: 9 },
  choice: {
    flexDirection: "row", alignItems: "center", gap: 8, minHeight: 49,
    borderRadius: 14, paddingHorizontal: 12, paddingVertical: 8,
    backgroundColor: "#F7F9F6", borderWidth: 1, borderColor: "#DDE5DA",
  },
  choiceSelected: { borderColor: "#52863C", backgroundColor: "#EDF9E7" },
  choiceLabel: { flex: 1, color: "#081126", fontFamily: fonts.semiBold, fontSize: 14, lineHeight: 20 },
  goalCard: { width: "48.5%", minHeight: 72, paddingHorizontal: 9 },
  goalIcon: { width: 32, height: 32, borderRadius: 11, backgroundColor: "#E6F1E0", alignItems: "center", justifyContent: "center" },
  check: {
    width: 18, height: 18, borderWidth: 1, borderColor: "#A5B5A4",
    borderRadius: 5, alignItems: "center", justifyContent: "center", backgroundColor: "#FFFFFF",
  },
  radio: { borderRadius: 9 },
  checkSelected: { backgroundColor: "#467C32", borderColor: "#467C32" },
  footer: { paddingTop: 8, paddingBottom: 12, borderTopWidth: 1, borderTopColor: "#EEF2EC" },
  selectionSummary: {
    flexDirection: "row", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between",
    columnGap: 12, marginBottom: 4,
  },
  selectionCount: { color: "#365624", fontFamily: fonts.oswaldSemiBold, fontSize: 16, paddingVertical: 6 },
  noSports: { flexDirection: "row", alignItems: "center", gap: 8, minHeight: 44 },
  noSportsLabel: { flexShrink: 1, color: "#374151", fontFamily: fonts.semiBold, fontSize: 13 },
  saveError: { color: "#B42318", fontFamily: fonts.semiBold, fontSize: 13, marginBottom: 10 },
  next: {
    minHeight: 56, borderRadius: 16, backgroundColor: "#9AEA62", padding: 12,
    flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 9,
  },
  nextDisabled: { backgroundColor: "#E9EEE6" },
  nextLabel: { color: "#081126", fontFamily: fonts.oswaldBold, fontSize: 17, letterSpacing: 0.5 },
  nextLabelDisabled: { color: "#637065" },
  skip: { alignSelf: "center", minHeight: 44, paddingHorizontal: 18, justifyContent: "center", marginBottom: 4 },
  skipLabel: { color: "#365624", fontFamily: fonts.semiBold, fontSize: 15, textDecorationLine: "underline" },
  pressed: { opacity: 0.75 },
});
