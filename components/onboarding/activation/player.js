import { EXTRA_SPORT_OPTIONS, SPORT_OPTIONS } from "@/constants/onboarding";

const sports = [...SPORT_OPTIONS, ...EXTRA_SPORT_OPTIONS];
const clean = (value) => typeof value === "string" ? value.trim() : "";

// Keep private onboarding fields out of the presentation layer.
export function playerIdentity(profile, account = {}) {
  const name = clean(profile.fullname) || clean(account.fullname) || clean(account.name);
  const selected = (profile.sportsPlayed ?? []).map((key) => sports.find((sport) => sport.key === key))
    .filter(Boolean);
  const primary = clean(profile.primarySport) || clean(account.primarySport);
  const primaryIndex = selected.findIndex(({ key, label }) => key === primary || label === primary);
  if (primaryIndex > 0) selected.unshift(...selected.splice(primaryIndex, 1));

  const rating = profile.provisionalRating ?? account.provisionalRating;
  return {
    name,
    initials: name.split(/\s+/).slice(0, 2).map((word) => Array.from(word)[0]).join("").toUpperCase(),
    picture: clean(profile.profilePicture) || clean(account.profilePicture) || clean(account.profileImage),
    sports: selected,
    location: clean(profile.city) || clean(profile.location?.city) || clean(profile.location)
      || clean(account.city) || clean(account.location),
    skill: clean(profile.skillLevel) || clean(account.skillLevel),
    rating: Number.isFinite(rating) && rating >= 0 ? rating : null,
  };
}
