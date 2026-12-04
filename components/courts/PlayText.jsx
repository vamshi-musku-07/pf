import { Text as RNText } from "react-native";
export { fonts } from "./fonts";

/** Drop-in for VYBE custom Text — keep RN Text API. */
export default function Text({ style, ...props }) {
  return <RNText style={style} {...props} />;
}
