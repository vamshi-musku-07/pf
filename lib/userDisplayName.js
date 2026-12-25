/** Real name shown to people: onboarding `fullname` first, then legacy name fields, then username. */
export function userDisplayName(user, fallback = "Player") {
  const raw = [user?.fullname, user?.fullName, user?.name, user?.displayName, user?.username]
    .map((value) => (typeof value === "string" ? value.trim() : ""))
    .find((value) => value && !value.includes("@"));
  if (raw) return raw;
  const email = String(user?.email || "").trim();
  if (email.includes("@")) return email.split("@")[0];
  return fallback;
}

export function userFirstName(user) {
  const name = userDisplayName(user, "");
  const first = name.split(/\s+/)[0] || "";
  return first ? first.charAt(0).toUpperCase() + first.slice(1) : "";
}
