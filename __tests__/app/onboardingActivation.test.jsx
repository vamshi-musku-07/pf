import { beforeEach, expect, jest, test } from "@jest/globals";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { useReducedMotion } from "react-native-reanimated";
import OnboardingSetupScreen from "@/app/onboarding-setup";
import { getProfileAPI, updateProfileAPI } from "@/services/ProfileApi";

const mockRouter = { replace: jest.fn() };
const mockAuth = { backendUser: { id: "test", name: "Alex Lee" }, updateBackendUser: jest.fn() };
const mockAnimation = {};
jest.mock("expo-router", () => ({ useRouter: () => mockRouter, useLocalSearchParams: () => ({}) }));
jest.mock("@/context/BackendAuthContext", () => ({ useBackendAuth: () => mockAuth }));
jest.mock("@/components/onboarding/PlayingAreaPicker", () => () => null);
jest.mock("@/components/onboarding/ProfilePhotoPicker", () => () => null);
jest.mock("@/lib/profileImageUpload", () => ({ DEFAULT_PROFILE_IMAGE: 98765 }));
jest.mock("@/services/ProfileApi", () => ({ getProfileAPI: jest.fn(), updateProfileAPI: jest.fn() }));
jest.mock("@/context/AppearanceContext", () => ({ useAppearance: () => ({ isDark: true }) }));
jest.mock("@/components/posts/CourtGameJoinSheet", () => ({ IosSpinner: () => null }));
jest.mock("@react-native-community/datetimepicker", () => ({}));
jest.mock("expo-image", () => ({ Image: require("react-native").Image }));
jest.mock("expo-linear-gradient", () => ({ LinearGradient: require("react-native").View }));
jest.mock("react-native-safe-area-context", () => ({
  SafeAreaView: require("react-native").View,
  useSafeAreaInsets: () => ({ top: 44, bottom: 20, left: 0, right: 0 }),
}));
jest.mock("react-native-gesture-handler", () => ({
  GestureDetector: ({ children }) => children,
  Gesture: { Pan: () => {
    const chain = () => pan;
    const pan = { enabled: chain, activeOffsetX: chain, failOffsetY: chain, onUpdate: chain, onFinalize: chain };
    return pan;
  } },
}));
jest.mock("react-native-reanimated", () => ({
  __esModule: true,
  default: require("react-native"),
  useAnimatedStyle: (read) => read(),
  useSharedValue: (value) => require("react").useRef({ value }).current,
  useFrameCallback: (callback) => {
    mockAnimation.frame = callback;
    return { setActive: () => {} };
  },
  useReducedMotion: jest.fn(),
  Easing: { linear: (value) => value },
  runOnJS: (fn) => fn,
  cancelAnimation: () => {},
  withTiming: (target, config, finish) => {
    if (finish) Object.assign(mockAnimation, { duration: config.duration, finish });
    return target;
  },
  withRepeat: (target) => target,
}));

beforeEach(async () => {
  jest.clearAllMocks();
  await AsyncStorage.clear();
  useReducedMotion.mockReturnValue(false);
  getProfileAPI.mockResolvedValue({ data: { gender: "other", dateOfBirth: "1996-01-02" } });
});

async function reachFinish() {
  render(<OnboardingSetupScreen />);
  await screen.findByText("Continue");
  fireEvent.press(screen.getByText("Continue"));
  fireEvent.press(screen.getByLabelText("Skip adding a profile photo"));
  fireEvent.press(screen.getByText("Continue"));
  fireEvent.press(screen.getByText("Continue"));
  fireEvent.press(screen.getByLabelText("Play sports"));
  fireEvent.press(screen.getByText("Continue"));
  fireEvent.press(screen.getByLabelText("Skip setting playing area"));
  fireEvent.press(screen.getByLabelText("Available for casual matches"));
  fireEvent.press(screen.getByText("Continue"));
  fireEvent.press(screen.getByLabelText("Badminton"));
  fireEvent.press(screen.getByLabelText("Cricket"));
}

test("blocks duplicate submissions, keeps failed saves editable, then holds until a choice", async () => {
  let resolveSave;
  updateProfileAPI.mockImplementationOnce(() => new Promise((resolve) => { resolveSave = resolve; }));
  await reachFinish();
  const finish = screen.getByText("Finish setup");
  act(() => {
    fireEvent.press(finish);
    fireEvent.press(finish);
  });
  expect(updateProfileAPI).toHaveBeenCalledTimes(1);
  expect(screen.queryByLabelText("Skip animation")).toBeNull();
  await act(async () => resolveSave({ success: false, data: updateProfileAPI.mock.calls[0][0] }));
  expect(screen.getByRole("alert")).toBeTruthy();
  expect(await AsyncStorage.getItem("onboarding_done_v1:test")).toBeNull();
  updateProfileAPI.mockImplementationOnce(async (data) => ({ data }));
  fireEvent.press(screen.getByText("Finish setup"));
  await screen.findByLabelText("Skip animation");
  expect(mockAnimation.duration).toBe(7000);
  expect(await AsyncStorage.getItem("onboarding_done_v1:test")).toBe("1");
  act(() => mockAnimation.finish(true));
  expect(screen.getByText("Welcome to PlayFlash, Alex Lee.")).toBeTruthy();
  expect(screen.UNSAFE_getByProps({source: 98765})).toBeTruthy();
  expect(mockRouter.replace).not.toHaveBeenCalled();
  fireEvent.press(screen.getByText("FIND MY FIRST MATCH"));
  fireEvent.press(screen.getByText("EXPLORE PLAYFLASH"));
  expect(mockRouter.replace).toHaveBeenCalledTimes(1);
  expect(mockRouter.replace).toHaveBeenCalledWith({ pathname: "/(tabs)/posts", params: { gamesOnly: "1" } });
});

test.each(["reduced motion", "skip", "slow frames"])("%s exposes dashboard navigation", async (mode) => {
  useReducedMotion.mockReturnValue(mode === "reduced motion");
  updateProfileAPI.mockImplementationOnce(async (data) => ({ data }));
  await reachFinish();
  fireEvent.press(screen.getByText("Finish setup"));
  if (mode !== "reduced motion") {
    const skip = await screen.findByLabelText("Skip animation");
    if (mode === "skip") fireEvent.press(skip);
    else act(() => {
      for (let i = 0; i < 10; i++) mockAnimation.frame({ timeSincePreviousFrame: 55 });
    });
  }
  fireEvent.press(await screen.findByText("EXPLORE PLAYFLASH"));
  expect(mockRouter.replace).toHaveBeenCalledWith("/(tabs)");
});
