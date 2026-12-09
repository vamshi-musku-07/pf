import { fonts as appFonts } from "@/constants/typography";

/** Re-export app fonts + courts aliases (Oswald headings, Manrope body). */
export const fonts = {
  ...appFonts,
  semibold: appFonts.semiBold,
  oswald: appFonts.oswald,
};

/** Same heading map as Home / Events / Split Bill. */
export const FONT = {
  heading: appFonts.oswaldBold,
  headingSemi: appFonts.oswaldSemiBold,
  body: appFonts.regular,
  bodyMedium: appFonts.medium,
  bodySemi: appFonts.semiBold,
  bodyBold: appFonts.bold,
};
