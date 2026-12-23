import { Share } from "react-native";
import { showToast } from "@/context/ToastContext";

const CODE_RE = /^PF-[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{6}$/;

/** "pf 7k3q9x" / "PF-7K3Q9X" -> "PF-7K3Q9X"; null when the text isn't a team code. */
export const normalizeTeamCode = (input) => {
  let s = String(input || "").toUpperCase().replace(/[\s-]/g, "");
  if (!s.startsWith("PF")) return null;
  s = s.slice(2);
  const code = `PF-${s}`;
  return CODE_RE.test(code) ? code : null;
};

/** True while the user is typing something that starts like a code ("PF-", "pf7k"). */
export const startsLikeTeamCode = (input) => /^\s*pf[\s-]?[a-z0-9]{0,6}\s*$/i.test(String(input || ""));

const setClipboard = (text) => {
  try {
    const Clipboard = require("react-native/Libraries/Components/Clipboard/Clipboard").default;
    Clipboard.setString(String(text || ""));
    return true;
  } catch {
    return false;
  }
};

export const shareTeamCode = async (team) => {
  const code = team?.teamCode;
  if (!code) return;
  const name = team?.teamName || "our team";
  const sport = team?.sport ? ` ${team.sport}` : "";
  try {
    await Share.share({
      message: `Challenge ${name}${sport ? ` (${team.sport})` : ""} on PlayFlash! Open your team > Opponents > Find and search our team code ${code}`,
    });
  } catch {
    // user dismissed the share sheet
  }
};

/** Copies the code; falls back to the share sheet where the clipboard module isn't available. */
export const copyTeamCode = (team) => {
  const code = team?.teamCode;
  if (!code) return;
  if (setClipboard(code)) showToast(`Copied ${code}`, "success");
  else shareTeamCode(team);
};
