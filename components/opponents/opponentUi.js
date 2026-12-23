import { CREATE_TEAM_SPORT_ICONS as sportIcons, SPORTS_LIST } from "@/constants/sports";
import { logoRequireMap } from "@/app/team/tabs/helpers";
import { getSportVariants, normalizeSportKey } from "@/lib/sportMatch";

/** Canonical sport names offered when posting (from the shared sports list). */
export const SPORT_NAMES = SPORTS_LIST.map((s) => s.name);

/** "football", "Soccer", "Ice Hockey" -> the matching SPORT_NAMES entry, else the input trimmed. */
export const canonicalSport = (sport) => {
  const variants = getSportVariants(sport).map(normalizeSportKey);
  return SPORT_NAMES.find((n) => variants.includes(normalizeSportKey(n))) || String(sport || "").trim();
};

export const sportDisplayName = (sport) => {
  const name = canonicalSport(sport);
  return name === "IceHockey" ? "Ice Hockey" : name;
};

export const sportIconSource = (sport) => sportIcons[canonicalSport(sport)] || null;

export const LIME = "#9AEA62";
export const NAVY = "#081126";
export const DEFAULT_TEAM_LOGO = require("@/assets/logos/default-team-logo.jpg");

/** Team logo: bundled preset path, remote URL, or the default PlayFlash team crest. */
export const teamLogoSource = (team) => {
  const logo = team?.teamlogo;
  if (logo && logoRequireMap[logo]) return logoRequireMap[logo];
  if (typeof logo === "string" && /^https?:\/\//.test(logo)) return { uri: logo };
  return DEFAULT_TEAM_LOGO;
};

export const timeAgo = (value) => {
  if (!value) return "";
  const t = new Date(value).getTime();
  if (Number.isNaN(t)) return "";
  const mins = Math.floor((Date.now() - t) / 60000);
  if (mins < 1) return "Just now";
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  return days === 1 ? "Yesterday" : `${days}d ago`;
};

export const whenLabel = (value) => {
  if (!value) return "";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "";
  const day = d.toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" });
  const time = d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
  return `${day} · ${time}`;
};

export const expiresLabel = (value) => {
  const t = new Date(value).getTime();
  if (Number.isNaN(t)) return "";
  const days = Math.ceil((t - Date.now()) / 86400000);
  if (days <= 0) return "Expires today";
  return days === 1 ? "Expires tomorrow" : `Expires in ${days} days`;
};

/** Short, user-facing message from an API error. */
export const apiErrorMessage = (err, fallback = "Please try again.") =>
  err?.response?.data?.message || err?.message || fallback;

export const apiErrorCode = (err) => err?.response?.data?.code || null;
