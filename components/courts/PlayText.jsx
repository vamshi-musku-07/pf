import { StyleSheet, Text as RNText } from "react-native";
import { fontFamilyForWeight } from "@/constants/typography";
export { fonts, FONT } from "./fonts";

/**
 * Courts text: Manrope by default; keep explicit fontFamily (Oswald headings).
 */
export default function Text({ style, ...props }) {
  const flat = StyleSheet.flatten(style) || {};
  if (flat.fontFamily) {
    return <RNText style={style} {...props} />;
  }
  const family = fontFamilyForWeight(flat.fontWeight);
  const next = { ...flat, fontFamily: family };
  delete next.fontWeight;
  return <RNText style={next} {...props} />;
}
