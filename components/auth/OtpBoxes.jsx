import { useEffect, useRef, useState } from "react";
import { StyleSheet, TextInput, View } from "react-native";
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withTiming,
} from "react-native-reanimated";
import { fonts } from "@/constants/typography";

function onlyDigits(text) {
  return String(text || "").replace(/\D/g, "");
}

/** Pull the code out of a pasted / autofilled SMS ("Your code is 123456"). */
function extractOtp(text, length) {
  const raw = String(text || "");
  const keyword = raw.match(
    new RegExp(`(?:otp|code|verification|passcode|pin)[^\\d]{0,12}(\\d{${length}})`, "i"),
  );
  if (keyword?.[1]) return keyword[1];
  const all = onlyDigits(raw);
  return all.length >= length ? all.slice(0, length) : null;
}

/**
 * Controlled OTP boxes: `value` is the code string, `onChange(code)` fires on every edit.
 * Changing `shakeKey` plays the error shake.
 */
export default function OtpBoxes({
  value = "",
  onChange,
  length = 6,
  error = false,
  disabled = false,
  autoFocus = true,
  shakeKey = 0,
  colors,
}) {
  const inputRefs = useRef([]);
  const [focusedIndex, setFocusedIndex] = useState(autoFocus ? 0 : -1);
  const shake = useSharedValue(0);
  const digits = Array.from({ length }, (_, i) => value[i] || "");

  useEffect(() => {
    if (!autoFocus) return undefined;
    const timer = setTimeout(() => inputRefs.current[0]?.focus(), 280);
    return () => clearTimeout(timer);
  }, [autoFocus]);

  useEffect(() => {
    if (!shakeKey) return;
    shake.value = withSequence(
      withTiming(-9, { duration: 50 }),
      withTiming(9, { duration: 70 }),
      withTiming(-6, { duration: 60 }),
      withTiming(6, { duration: 60 }),
      withTiming(0, { duration: 50 }),
    );
    inputRefs.current[0]?.focus();
  }, [shake, shakeKey]);

  const shakeStyle = useAnimatedStyle(() => ({ transform: [{ translateX: shake.value }] }));

  const emit = (next) => onChange?.(next.join("").slice(0, length));

  const applyFull = (code) => {
    const cleaned = onlyDigits(code).slice(0, length);
    if (!cleaned) return;
    emit(Array.from({ length }, (_, i) => cleaned[i] || ""));
    if (cleaned.length >= length) inputRefs.current[length - 1]?.blur();
    else inputRefs.current[cleaned.length]?.focus();
  };

  const onChangeAt = (index, text) => {
    const fromSms = extractOtp(text, length);
    if (fromSms) {
      applyFull(fromSms);
      return;
    }
    const incoming = onlyDigits(text);
    if (incoming.length > 1) {
      applyFull(incoming);
      return;
    }
    const next = [...digits];
    next[index] = incoming.slice(-1);
    emit(next);
    if (incoming && index < length - 1) inputRefs.current[index + 1]?.focus();
    if (incoming && index === length - 1) inputRefs.current[index]?.blur();
  };

  const onKeyPressAt = (index, key) => {
    if (key !== "Backspace") return;
    if (digits[index]) {
      const next = [...digits];
      next[index] = "";
      emit(next);
      return;
    }
    if (index > 0) {
      const next = [...digits];
      next[index - 1] = "";
      emit(next);
      inputRefs.current[index - 1]?.focus();
    }
  };

  return (
    <Animated.View style={[styles.row, shakeStyle]}>
      {digits.map((digit, index) => {
        const focused = focusedIndex === index;
        const borderColor = error
          ? colors.error
          : focused || digit
            ? colors.active
            : colors.border;
        return (
          <View key={`otp-${index}`} style={styles.cell}>
            <TextInput
              ref={(ref) => {
                inputRefs.current[index] = ref;
              }}
              value={digit}
              editable={!disabled}
              onChangeText={(text) => onChangeAt(index, text)}
              onKeyPress={({ nativeEvent }) => onKeyPressAt(index, nativeEvent.key)}
              onFocus={() => setFocusedIndex(index)}
              onBlur={() => setFocusedIndex((current) => (current === index ? -1 : current))}
              keyboardType="number-pad"
              textContentType={index === 0 ? "oneTimeCode" : "none"}
              autoComplete={index === 0 ? "sms-otp" : "off"}
              importantForAutofill={index === 0 ? "yes" : "no"}
              autoCorrect={false}
              spellCheck={false}
              maxLength={index === 0 ? length : 1}
              selectTextOnFocus
              accessibilityLabel={`Digit ${index + 1} of ${length}`}
              style={[
                styles.input,
                {
                  borderColor,
                  backgroundColor: digit || focused ? colors.filled : colors.input,
                  color: colors.text,
                  opacity: disabled ? 0.6 : 1,
                },
              ]}
            />
          </View>
        );
      })}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    gap: 8,
  },
  cell: {
    flex: 1,
  },
  input: {
    height: 54,
    borderRadius: 14,
    borderWidth: 1.5,
    textAlign: "center",
    fontSize: 20,
    fontFamily: fonts.bold,
    padding: 0,
  },
});
