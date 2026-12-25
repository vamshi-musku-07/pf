export const GENDER_OPTIONS = [
  { key: "female", label: "Female" },
  { key: "male", label: "Male" },
  { key: "other", label: "Other" },
  { key: "prefer_not_to_say", label: "Prefer not to say" },
];

export const GOAL_OPTIONS = [
  { key: "play_sports", label: "Play sports", icon: "walk-outline" },
  { key: "coach_players", label: "Coach players", icon: "clipboard-outline" },
  { key: "manage_team", label: "Manage a team", icon: "people-outline" },
  { key: "manage_facility", label: "Manage a sports facility", icon: "business-outline" },
  { key: "organize_tournaments", label: "Organize tournaments", icon: "trophy-outline" },
  { key: "follow_sports", label: "Follow sports", icon: "tv-outline" },
  { key: "book_courts", label: "Book courts", icon: "location-outline" },
  { key: "join_events", label: "Join sports events", icon: "calendar-outline" },
];

export const SPORT_OPTIONS = [
  { key: "Badminton", label: "Badminton", image: require("../assets/onboarding/badminton.png") },
  { key: "Cricket", label: "Cricket", image: require("../assets/onboarding/cricket.png") },
  { key: "Football", label: "Football", image: require("../assets/onboarding/football.png") },
  { key: "Basketball", label: "Basketball", image: require("../assets/onboarding/basketball.png") },
  { key: "Tennis", label: "Tennis", image: require("../assets/onboarding/tennis.png") },
  { key: "Volleyball", label: "Volleyball", image: require("../assets/onboarding/volleyball.png") },
  { key: "TableTennis", label: "Table Tennis", image: require("../assets/onboarding/table-tennis.png") },
  { key: "Swimming", label: "Swimming", image: require("../assets/onboarding/swimming.png") },
  { key: "Pickleball", label: "Pickleball", image: require("../assets/onboarding/pickleball.png") },
  { key: "Hockey", label: "Hockey", image: require("../assets/onboarding/hockey.png") },
];

export const EXTRA_SPORT_OPTIONS = [
  { key: "Padel", label: "Padel", image: require("../assets/onboarding/padel.png") },
  { key: "Baseball", label: "Baseball", image: require("../assets/onboarding/baseball.png") },
  { key: "Rugby", label: "Rugby", image: require("../assets/onboarding/rugby.png") },
  { key: "IceHockey", label: "Ice Hockey", image: require("../assets/onboarding/ice-hockey.png") },
  { key: "Chess", label: "Chess", image: require("../assets/onboarding/chess.png") },
  { key: "Snooker", label: "Snooker", image: require("../assets/onboarding/snooker.png") },
  { key: "Pool", label: "Pool", image: require("../assets/onboarding/pool.png") },
];

export const MATCHMAKING_OPTIONS = [
  {
    key: "casual_matches",
    label: "Available for casual matches",
    icon: "happy-outline",
  },
  {
    key: "ranked_matches",
    label: "Available for ranked matches",
    icon: "trophy-outline",
  },
  {
    key: "team_recruitment",
    label: "Available for team recruitment",
    icon: "people-outline",
  },
  {
    key: "last_minute_replacements",
    label: "Available for last-minute replacement requests",
    icon: "flash-outline",
  },
];
