import { Image } from "expo-image";

export const art = {
  bolt: require("../../../assets/onboarding/activation/bolt.png"),
  mark: require("../../../assets/logos/applogo-hero.png"),
  wordmark: require("../../../assets/logos/applogo.png"),
  material: require("../../../assets/onboarding/activation/material.jpg"),
  cricket: require("../../../assets/onboarding/activation/cricket.png"),
};

export const milestones = [
  { label: "FIND YOUR\nOPPONENT", image: require("../../../assets/onboarding/activation/radar.png") },
  { label: "ACCEPT THE\nCHALLENGE", image: require("../../../assets/onboarding/activation/challenge.png") },
  { label: "CLIMB THE\nRANKS", image: require("../../../assets/onboarding/activation/podium.png") },
];

export function preloadActivation() {
  const sources = [art.bolt, art.material, art.wordmark, art.cricket, ...milestones.map(({ image }) => image)];
  // Keep decoded references only for the lifetime of this onboarding screen.
  const decoded = new Map();
  for (const source of sources) {
    Promise.resolve().then(() => Image.loadAsync(source))
      .then((ref) => decoded.set(source, ref)).catch(() => {});
  }
  return decoded;
}
