import React from "react";
import { expect, jest, test } from "@jest/globals";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { NavigationContainer } from "@react-navigation/native";
import FindMatch from "@/app/find-match";

jest.mock("expo-router", () => ({ useRouter: () => ({}) }));
let mockDark = false;
let mockReduced = true;
jest.mock("@/context/AppearanceContext", () => ({ useAppearance: () => ({ isDark: mockDark }) }));
jest.mock("expo-image", () => ({ Image: require("react-native").Image }));
jest.mock("expo-haptics", () => ({ selectionAsync: async () => {} }));
jest.mock("@/features/matchmaking/AreaMap", () => require("react-native").View);
jest.mock("react-native-reanimated", () => ({
  ...require("react-native-reanimated/mock"),
  useReducedMotion: () => mockReduced,
}));
jest.mock("react-native-safe-area-context", () => ({
  ...jest.requireActual("react-native-safe-area-context/jest/mock").default,
  SafeAreaView: require("react-native").View,
}));
const open = () =>
  render(
    <NavigationContainer>
      <FindMatch />
    </NavigationContainer>,
  );
const press = async (text) => fireEvent.press(await screen.findByText(text));

test("the top challenge shortcut opens the selected opponent with dark theme and motion enabled", async () => {
  mockDark = true;
  mockReduced = false;
  try {
    open();
    fireEvent.press(screen.getByLabelText("Challenge a player"));
    fireEvent.press(await screen.findByLabelText("Challenge Arjun Reddy"));
    expect(await screen.findByText("Send Challenge")).toBeTruthy();
    expect(screen.getByText("Arjun Reddy")).toBeTruthy();
  } finally {
    mockDark = false;
    mockReduced = true;
  }
}, 15000);

test("browse, compare and send a challenge", async () => {
  open();
  expect(screen.getByLabelText("Loading players")).toBeTruthy();
  await press("Rahul Sharma");
  expect(await screen.findByText("HOW YOU COMPARE")).toBeTruthy();
  await press("Challenge Rahul");
  await press("Ranked");
  await press("Send Challenge");
  await press("View sent challenges");
  expect(await screen.findByText("Rahul Sharma")).toBeTruthy();
  expect(await screen.findAllByText(/Ranked · Singles/)).toHaveLength(2);
  fireEvent.press(screen.getAllByText("Cancel challenge")[0]);
}, 12000);
test("open game participants and join/leave", async () => {
  open();
  await press("Open Games");
  fireEvent.press((await screen.findAllByText("View details"))[0]);
  await press("Join game");
  expect(await screen.findByText("Vamshi Reddy")).toBeTruthy();
  await press("Leave game");
  await waitFor(() => expect(screen.queryByText("Vamshi Reddy")).toBeNull());
}, 10000);
test("filter to an empty set and recover", async () => {
  open();
  fireEvent.press(screen.getByLabelText("Match preferences"));
  await press("≤ ₹100");
  await press("Show 0 players");
  await press("Widen search to 20 km");
  expect(await screen.findByText("Rahul Sharma")).toBeTruthy();
}, 9000);

test("search can expire or lead through simulated booking to check-in", async () => {
  jest.useFakeTimers();
  const advance = async (ms) =>
    act(async () => {
      jest.advanceTimersByTime(ms);
    });
  try {
    open();
    fireEvent.press(screen.getByText("Find Player"));
    await advance(4100);
    expect(screen.getByText("MATCH FOUND")).toBeTruthy();
    await advance(20500);
    fireEvent.press(screen.getByText("Search again"));
    await advance(4100);
    fireEvent.press(screen.getByText("Accept Match"));
    await advance(1600);
    fireEvent.press((await screen.findAllByText("Select court"))[0]);
    await press("Open match lobby");
    await press("Check in");
    expect(await screen.findByText("Checked in")).toBeTruthy();
  } finally {
    jest.useRealTimers();
  }
}, 15000);

test("recover from offline and host from the empty games list", async () => {
  open();
  fireEvent.press(await screen.findByLabelText("Demo settings"));
  await press("Offline");
  await press("Retry");
  fireEvent.press(await screen.findByLabelText("Demo settings"));
  await press("No games");
  expect(await screen.findByText("No upcoming games")).toBeTruthy();
  await press("Host a game");
  await press("Doubles");
  await press("Private");
  await press("Create game");
  expect(await screen.findByText(/Doubles · All levels · Private/)).toBeTruthy();
}, 12000);
