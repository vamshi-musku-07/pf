import { expect, test } from "@jest/globals";
import { playerIdentity } from "@/components/onboarding/activation/player";
import { EXTRA_SPORT_OPTIONS, SPORT_OPTIONS } from "@/constants/onboarding";

test("the card uses only public profile fields and omits unavailable stats", () => {
  const player = playerIdentity({
    fullname: "  Sam Lee ", dateOfBirth: "1995-05-05", gender: "other", sportsPlayed: [],
  }, {});
  expect(player).toEqual({
    name: "Sam Lee", initials: "SL", picture: "", sports: [], location: "", skill: "", rating: null,
  });
});

test("a declared primary sport leads without changing the original selection", () => {
  const sportsPlayed = ["Badminton", "Cricket", "Football"];
  const player = playerIdentity({
    sportsPlayed, primarySport: "Cricket", city: "Chennai", provisionalRating: 0,
  }, { name: "Alex", profilePicture: "portrait.png", skillLevel: "Beginner" });
  expect(player.sports.map((sport) => sport.key)).toEqual(["Cricket", "Badminton", "Football"]);
  expect(sportsPlayed[0]).toBe("Badminton");
  expect(player).toMatchObject({
    name: "Alex", initials: "A", location: "Chennai", rating: 0, skill: "Beginner", picture: "portrait.png",
  });
});

test.each([...SPORT_OPTIONS, ...EXTRA_SPORT_OPTIONS])("resolves $label equipment", (sport) => {
  const player = playerIdentity({ fullname: "Alex", sportsPlayed: [sport.key] }, {});
  expect(player.sports).toEqual([sport]);
  expect(player.sports[0].image).toBeDefined();
});
