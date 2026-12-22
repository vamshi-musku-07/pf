import React, { useCallback, useState } from "react";
import {
  Image,
  Platform,
  StyleSheet,
  Text,
  TouchableOpacity,
  useWindowDimensions,
  View,
} from "react-native";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { LinearGradient } from "expo-linear-gradient";
import { StatusBar } from "expo-status-bar";
import { getAuthRedirectParams } from "@/lib/authRedirect";
import { fonts } from "@/constants/typography";
import SlideToGetStarted from "@/components/SlideToGetStarted";

const BG = "#F6F7F5";
const BRAND_GREEN = "#00B665";
const heroImage = require("../../assets/images/welcome-hero-green.jpg");

const WelcomeScreen = () => {
  const router = useRouter();
  const params = useLocalSearchParams();
  const { height: windowHeight } = useWindowDimensions();
  const authRedirectParams = getAuthRedirectParams(params.redirect);
  const [sliderKey, setSliderKey] = useState(0);

  useFocusEffect(
    useCallback(() => {
      setSliderKey((k) => k + 1);
    }, []),
  );

  const goSignUp = () =>
    router.push({
      pathname: "/(auth)/sign-up",
      params: authRedirectParams,
    });

  const goSignIn = () =>
    router.push({
      pathname: "/(auth)/sign-in",
      params: authRedirectParams,
    });

  const heroHeight = Math.round(windowHeight * 0.58);

  return (
    <View style={styles.root}>
      <StatusBar style="dark" translucent backgroundColor="transparent" />

      {/* Top Editorial Hero Image */}
      <View style={[styles.heroWrap, { height: heroHeight }]}>
        <Image source={heroImage} style={styles.heroImg} resizeMode="cover" />
        <LinearGradient
          colors={["transparent", "rgba(246,247,245,0.25)", "rgba(246,247,245,0.88)", BG]}
          locations={[0, 0.55, 0.85, 1]}
          style={styles.heroFade}
          pointerEvents="none"
        />
      </View>

      {/* Bottom Content */}
      <SafeAreaView style={styles.content} edges={["bottom"]}>
        <View style={styles.copyWrap}>
          <Text style={styles.titleLine1}>Discover Your</Text>
          <Text style={styles.titleLine2}>Ultimate Arena</Text>

          <Text style={styles.subtitle}>
            Courts, teams, and pickup games matched to your level in seconds.
          </Text>
        </View>

        <View style={styles.actionsWrap}>
          <View style={styles.sliderShadow}>
            <SlideToGetStarted
              key={sliderKey}
              label="Swipe to start"
              onComplete={goSignUp}
              trackColor="#FFFFFF"
              trackBorderColor="#E6FAD9"
              labelFontFamily={fonts.oswaldBold}
              labelColor="#111827"
              thumbIconColor="#9AEA62"
            />
          </View>

          <TouchableOpacity
            onPress={goSignIn}
            activeOpacity={0.75}
            style={styles.signInRow}
          >
            <Text style={styles.signInText}>
              Already have an account?{" "}
              <Text style={styles.signInLink}>Sign in</Text>
            </Text>
          </TouchableOpacity>

          <Text style={styles.legalText}>
            By continuing you agree to the{" "}
            <Text
              style={styles.legalLink}
              onPress={() =>
                router.push({
                  pathname: "/data-protection",
                  params: { backTo: "/(auth)/welcome" },
                })
              }
            >
              Privacy Policy
            </Text>
            {" "}and{" "}
            <Text
              style={styles.legalLink}
              onPress={() =>
                router.push({
                  pathname: "/terms-of-use",
                  params: { backTo: "/(auth)/welcome" },
                })
              }
            >
              Terms of Use
            </Text>
            .
          </Text>
        </View>
      </SafeAreaView>
    </View>
  );
};

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: BG,
  },
  heroWrap: {
    width: "100%",
    overflow: "hidden",
  },
  heroImg: {
    width: "100%",
    height: "100%",
  },
  heroFade: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    height: 120,
  },
  content: {
    flex: 1,
    justifyContent: "flex-end",
    paddingHorizontal: 24,
    paddingBottom: 14,
  },
  copyWrap: {
    marginBottom: 22,
  },
  titleLine1: {
    fontSize: 46,
    lineHeight: 50,
    fontFamily: fonts.jakarta,
    color: "#0B0B0D",
    letterSpacing: -0.8,
  },
  titleLine2: {
    fontSize: 42,
    lineHeight: 48,
    fontFamily: fonts.script,
    color: "#9CA3AF",
    marginTop: 2,
  },
  subtitle: {
    fontSize: 14.5,
    lineHeight: 21,
    fontFamily: fonts.medium,
    color: "#6B7280",
    marginTop: 12,
    maxWidth: 310,
  },
  actionsWrap: {
    marginTop: 0,
  },
  sliderShadow: {
    ...Platform.select({
      ios: {
        shadowColor: "#111827",
        shadowOffset: { width: 0, height: 8 },
        shadowOpacity: 0.08,
        shadowRadius: 16,
      },
      android: { elevation: 3 },
      default: {},
    }),
  },
  signInRow: {
    alignItems: "center",
    marginTop: 8,
    paddingVertical: 4,
  },
  signInText: {
    fontSize: 13.5,
    color: "#6B7280",
    fontWeight: "500",
  },
  signInLink: {
    color: BRAND_GREEN,
    fontWeight: "700",
  },
  legalText: {
    marginTop: 8,
    fontSize: 11,
    lineHeight: 16,
    color: "#9CA3AF",
    textAlign: "center",
  },
  legalLink: {
    color: "#4B5563",
    fontWeight: "600",
  },
});

export default WelcomeScreen;
