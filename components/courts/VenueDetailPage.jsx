import { Ionicons } from "@expo/vector-icons";
import { BlurView } from "expo-blur";
import { LinearGradient } from "expo-linear-gradient";
import { useState } from "react";
import {
  Dimensions,
  Image,
  Linking,
  Modal,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import SaveBookmarkButton from "./SaveBookmarkButton";
import Text from "./PlayText";
import VenueInfoSheet from "./VenueInfoSheet";
import { useVenueDetail } from "./VenueDetailContext";
import { useHomeTheme } from "./usePlayTheme";

const { width: SCREEN_WIDTH, height: SCREEN_HEIGHT } = Dimensions.get("window");
const MEDIA_HEIGHT = Math.min(SCREEN_WIDTH * 0.92, SCREEN_HEIGHT * 0.46);
const SHEET_OVERLAP = 28;
const H_PAD = 20;
const GALLERY_GAP = 10;
const GALLERY_SIZE = (SCREEN_WIDTH - H_PAD * 2 - GALLERY_GAP) / 2;

function photoSlides(venue) {
  if (venue.photos?.length) return venue.photos;
  return venue.image ? [venue.image] : [];
}

function placeLabel(sport, count) {
  const name = String(sport || "").toLowerCase();
  const one = count === 1;
  let word = one ? "court" : "courts";
  if (name.includes("swim")) word = one ? "pool" : "pools";
  else if (name.includes("table")) word = one ? "table" : "tables";
  else if (name.includes("net") || (name.includes("cricket") && !name.includes("box"))) word = one ? "pitch" : "pitches";
  else if (name.includes("football") || name.includes("turf") || name.includes("box cricket") || name.includes("futsal") || name.includes("hockey")) word = one ? "turf" : "turfs";
  return `${count} ${word}`;
}

function sportChoices(venue) {
  const counts = new Map();
  (venue.courts || []).forEach((court) => {
    const name = String(court.sport || "").trim();
    if (!name) return;
    counts.set(name, (counts.get(name) || 0) + 1);
  });
  return (venue.sports || []).map((sport) => {
    const count = counts.get(sport) || 1;
    return { sport, label: placeLabel(sport, count) };
  });
}

export default function VenueDetailPage({ venue }) {
  const insets = useSafeAreaInsets();
  const { colors, dark, isDark } = useHomeTheme();
  const { openSlots } = useVenueDetail();
  const [sheet, setSheet] = useState(null);
  const [photoIndex, setPhotoIndex] = useState(0);
  const [sportOpen, setSportOpen] = useState(false);

  if (!venue) return null;

  const photos = photoSlides(venue);
  const footerBottom = Math.max(insets.bottom, 10);
  const footerHeight = 72 + footerBottom;
  const sports = venue.sports || [];
  const policies = venue.policies || [];
  const sportLabel =
    sports.length === 1 ? "1 SPORT AVAILABLE" : `${sports.length} SPORTS AVAILABLE`;
  const manySports = sports.length > 1;
  const primarySport = sports[0];
  const choices = sportChoices(venue);

  const book = (sport) => {
    setSportOpen(false);
    if (!sport) {
      openSlots(venue);
      return;
    }
    const courts = (venue.courts || []).filter((court) => court.sport === sport);
    openSlots({
      ...venue,
      sports: [sport],
      sportPick: sport,
      courts: courts.length ? courts : venue.courts });
  };

  const handleShare = () => {
    Share.share({ message: `${venue.name}\n${venue.distance} • ${venue.area}` });
  };

  const handleDirections = () => {
    const lat = Number(venue.lat);
    const lng = Number(venue.lng);
    if (Number.isFinite(lat) && Number.isFinite(lng)) {
      const place = venue.placeId
        ? `&destination_place_id=${encodeURIComponent(venue.placeId)}`
        : "";
      Linking.openURL(`https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}${place}`);
      return;
    }
    const query = encodeURIComponent(venue.mapAddress || venue.address || venue.area || venue.name);
    Linking.openURL(`https://www.google.com/maps/search/?api=1&query=${query}`);
  };

  return (
    <View style={[styles.page, dark({ backgroundColor: colors.bg })]}>
      <ScrollView
        style={styles.scrollView}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        nestedScrollEnabled
      >
        <View style={[styles.mediaLayer, { height: MEDIA_HEIGHT }]}>
          {photos.length > 1 ? (
            <ScrollView
              horizontal
              pagingEnabled
              nestedScrollEnabled
              directionalLockEnabled
              showsHorizontalScrollIndicator={false}
              style={styles.heroPager}
              onMomentumScrollEnd={(event) => {
                const index = Math.round(event.nativeEvent.contentOffset.x / SCREEN_WIDTH);
                setPhotoIndex(Math.max(0, Math.min(index, photos.length - 1)));
              }}
            >
              {photos.map((photo, index) => (
                <Image
                  key={`${venue.id}-photo-${index}`}
                  source={photo}
                  style={styles.heroSlide}
                  resizeMode="cover"
                />
              ))}
            </ScrollView>
          ) : photos[0] ? (
            <Image source={photos[0]} style={styles.heroSlide} resizeMode="cover" />
          ) : null}
          <LinearGradient
            colors={["rgba(0,0,0,0.35)", "transparent", "rgba(0,0,0,0.15)"]}
            locations={[0, 0.45, 1]}
            style={StyleSheet.absoluteFill}
            pointerEvents="none"
          />
          {photos.length > 1 ? (
            <View style={styles.dots} pointerEvents="none">
              {photos.map((photo, index) => (
                <View
                  key={`${venue.id}-dot-${index}`}
                  style={[styles.dot, index === photoIndex && styles.dotActive]}
                />
              ))}
            </View>
          ) : null}
        </View>
        <View
          style={[
            styles.sheetBody,
            { minHeight: SCREEN_HEIGHT - MEDIA_HEIGHT, paddingBottom: footerHeight + 24 },
            dark({ backgroundColor: colors.sheet }),
          ]}
        >
          <View style={styles.handleWrap}>
            <View style={[styles.handle, dark({ backgroundColor: colors.borderStrong })]} />
          </View>

          <View style={styles.sheetContent}>
            <View style={styles.titleRow}>
              <Text style={[styles.title, dark({ color: colors.text })]} numberOfLines={2}>
                {venue.name}
              </Text>
              <View style={styles.rating}>
                <View style={styles.ratingScore}>
                  <Text style={styles.ratingScoreText}>{venue.rating}</Text>
                  <Ionicons name="star" size={10} color="#FFFFFF" />
                </View>
                <Text style={styles.ratingBrand}>Google</Text>
                <Text style={[styles.ratingCount, dark({ color: colors.textMuted })]}>
                  {venue.ratings}
                </Text>
              </View>
            </View>

            <Text style={[styles.address, dark({ color: colors.textSecondary })]}>
              {venue.distance} • {venue.address}
            </Text>

            <View style={styles.actionRow}>
              <Pressable
                onPress={handleDirections}
                style={[styles.actionBtn, dark({ borderColor: colors.border, backgroundColor: colors.surface })]}
                className="active:opacity-80"
              >
                <Ionicons name="navigate-outline" size={16} color={colors.text} />
                <Text style={[styles.actionText, dark({ color: colors.text })]}>Directions</Text>
              </Pressable>
            </View>

            <Text style={[styles.sectionLabel, dark({ color: colors.textMuted })]}>{sportLabel}</Text>
            <View style={styles.sportRow}>
              {sports.map((sport) => (
                <View
                  key={sport}
                  style={[styles.sportChip, dark({ borderColor: colors.border, backgroundColor: colors.surface })]}
                >
                  <Ionicons name="grid-outline" size={16} color={colors.text} />
                  <Text style={[styles.sportChipText, dark({ color: colors.text })]}>{sport}</Text>
                </View>
              ))}
            </View>

            {venue.amenities?.length ? (
              <>
            <Text style={[styles.sectionLabel, dark({ color: colors.textMuted })]}>
              AMENITIES AVAILABLE
            </Text>
            <View style={styles.amenityGrid}>
              {venue.amenities.map((item) => (
                <View key={item.label} style={styles.amenity}>
                  <Ionicons name={item.icon} size={18} color={colors.textSecondary} />
                  <Text style={[styles.amenityText, dark({ color: colors.text })]}>{item.label}</Text>
                </View>
              ))}
            </View>
              </>
            ) : null}

            {venue.gallery?.length ? (
              <>
            <Text style={[styles.sectionLabel, dark({ color: colors.textMuted })]}>GALLERY</Text>
            <View style={styles.gallery}>
              <View style={styles.galleryTop}>
                {venue.gallery.slice(0, 2).map((image, index) => (
                  <Image
                    key={`top-${index}`}
                    source={image}
                    style={styles.galleryImage}
                    resizeMode="cover"
                  />
                ))}
              </View>
              {venue.gallery[2] ? (
                <Image source={venue.gallery[2]} style={styles.galleryImage} resizeMode="cover" />
              ) : null}
            </View>
              </>
            ) : null}

            {policies.length ? (
              <>
            <Text style={[styles.sectionLabel, dark({ color: colors.textMuted })]}>MORE</Text>
            <View
              style={[
                styles.policyCard,
                dark({ borderColor: colors.border, backgroundColor: colors.surface }),
              ]}
            >
              {policies.map((policy, index) => (
                  <Pressable
                    key={policy.id}
                    onPress={() => setSheet(policy.id)}
                    style={[
                      styles.policyRow,
                      index > 0 && styles.policyDivider,
                      index > 0 && dark({ borderTopColor: colors.border }),
                    ]}
                    className="active:opacity-80"
                  >
                    <Ionicons name={policy.icon} size={18} color={colors.textSecondary} />
                    <View style={styles.policyCopy}>
                      <Text style={[styles.policyTitle, dark({ color: colors.text })]}>
                        {policy.title}
                      </Text>
                    </View>
                    <Ionicons name="chevron-forward" size={16} color={colors.textMuted} />
                  </Pressable>
                ))}
            </View>
              </>
            ) : null}
          </View>
        </View>
      </ScrollView>

      <View pointerEvents="box-none" style={[styles.topActions, { paddingTop: insets.top + 8 }]}>
        <View style={styles.topActionsRight}>
          <SaveBookmarkButton
            item={{
              id: venue.id,
              title: venue.name,
              image: venue.image,
              type: "venue" }}
            size={40}
            iconSize={20}
            color="#FFFFFF"
            backgroundColor="rgba(0,0,0,0.35)"
            style={styles.overlayBtn}
          />
          <Pressable style={styles.overlayBtn} onPress={handleShare}>
            <Ionicons name="share-outline" size={20} color="#FFFFFF" />
          </Pressable>
        </View>
      </View>

      <View
        style={[
          styles.footerDock,
          { paddingBottom: footerBottom },
          dark({ backgroundColor: colors.surface, borderTopColor: colors.border }),
        ]}
      >
        <View style={styles.footerBar}>
          {manySports ? null : (
            <Text style={[styles.footerSport, dark({ color: colors.text })]} numberOfLines={1}>
              {primarySport}
            </Text>
          )}
          <Pressable
            style={[styles.bookBtn, manySports && styles.bookBtnFull, dark({ backgroundColor: colors.cta })]}
            className="active:opacity-90"
            onPress={() => (manySports ? setSportOpen(true) : book())}
          >
            <Text style={[styles.bookBtnText, dark({ color: colors.ctaText })]}>Book slots</Text>
          </Pressable>
        </View>
      </View>
      <Modal
        visible={sportOpen}
        transparent
        animationType="slide"
        statusBarTranslucent
        onRequestClose={() => setSportOpen(false)}
      >
        <View style={styles.sportModal}>
          <Pressable style={StyleSheet.absoluteFill} onPress={() => setSportOpen(false)}>
            <BlurView intensity={55} tint="dark" style={StyleSheet.absoluteFill} />
            <View style={styles.sportDim} />
          </Pressable>
          <View
            style={[
              styles.sportSheet,
              { paddingBottom: footerBottom, backgroundColor: isDark ? colors.sheet : "#FFFFFF" },
            ]}
          >
            <View style={styles.sportHead}>
              <Text style={[styles.sportTitle, { color: colors.text }]}>Select sport</Text>
              <Pressable onPress={() => setSportOpen(false)} hitSlop={10}>
                <Ionicons name="close" size={22} color={colors.text} />
              </Pressable>
            </View>
            <View style={styles.sportGrid}>
              {choices.map((item) => (
                <Pressable
                  key={item.sport}
                  style={[
                    styles.sportCard,
                    { backgroundColor: isDark ? colors.surfaceMuted : "#F3F4F6" },
                  ]}
                  onPress={() => book(item.sport)}
                >
                  <Text style={[styles.sportName, { color: colors.text }]}>{item.sport}</Text>
                  <View style={styles.sportMeta}>
                    <Text style={[styles.sportCount, { color: colors.textSecondary }]}>{item.label}</Text>
                    <Ionicons name="chevron-forward" size={14} color={colors.textSecondary} />
                  </View>
                </Pressable>
              ))}
            </View>
          </View>
        </View>
      </Modal>
      <VenueInfoSheet type={sheet} onClose={() => setSheet(null)} />
    </View>
  );
}

const styles = StyleSheet.create({
  page: {
    width: SCREEN_WIDTH,
    flex: 1,
    backgroundColor: "#FFFFFF" },
  mediaLayer: {
    overflow: "hidden",
    backgroundColor: "#111111" },
  heroPager: {
    width: SCREEN_WIDTH,
    height: MEDIA_HEIGHT },
  heroSlide: {
    width: SCREEN_WIDTH,
    height: MEDIA_HEIGHT,
    backgroundColor: "#111111" },
  dots: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: SHEET_OVERLAP + 16,
    flexDirection: "row",
    justifyContent: "center",
    gap: 5 },
  dot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: "rgba(255,255,255,0.45)" },
  dotActive: {
    backgroundColor: "#FFFFFF" },
  scrollView: {
    flex: 1 },
  scrollContent: {
    flexGrow: 1 },
  sheetBody: {
    marginTop: -SHEET_OVERLAP,
    backgroundColor: "#FFFFFF",
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    overflow: "hidden" },
  handleWrap: {
    alignItems: "center",
    paddingTop: 12 },
  handle: {
    width: 40,
    height: 4,
    borderRadius: 999,
    backgroundColor: "#D1D5DB" },
  sheetContent: {
    paddingHorizontal: H_PAD,
    paddingTop: 8 },
  titleRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 12,
    marginTop: 8 },
  title: {
    flex: 1,
    fontSize: 22,
    lineHeight: 28,
    color: "#111827" },
  rating: {
    alignItems: "flex-end" },
  ratingScore: {
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
    backgroundColor: "#16A34A",
    borderRadius: 6,
    paddingHorizontal: 6,
    paddingVertical: 3 },
  ratingScoreText: {
    color: "#FFFFFF",
    fontSize: 12 },
  ratingBrand: {
    marginTop: 3,
    color: "#4285F4",
    fontSize: 11 },
  ratingCount: {
    marginTop: 1,
    fontSize: 11,
    color: "#9CA3AF" },
  address: {
    marginTop: 8,
    fontSize: 13,
    lineHeight: 18,
    color: "#6B7280" },
  actionRow: {
    flexDirection: "row",
    gap: 10,
    marginTop: 14 },
  actionBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    borderWidth: 1,
    borderColor: "#E5E7EB",
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 8,
    backgroundColor: "#FFFFFF" },
  actionText: {
    fontSize: 13,
    color: "#111827" },
  sectionLabel: {
    marginTop: 22,
    marginBottom: 12,
    fontSize: 12,
    letterSpacing: 1.1,
    color: "#9CA3AF" },
  sportRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8 },
  sportChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    borderWidth: 1,
    borderColor: "#E5E7EB",
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 10,
    backgroundColor: "#FFFFFF" },
  sportChipText: {
    fontSize: 14,
    color: "#111827" },
  amenityGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    rowGap: 14 },
  amenity: {
    width: "50%",
    flexDirection: "row",
    alignItems: "center",
    gap: 10 },
  amenityText: {
    fontSize: 14,
    color: "#111827" },
  gallery: {
    gap: GALLERY_GAP },
  galleryTop: {
    flexDirection: "row",
    gap: GALLERY_GAP },
  galleryImage: {
    width: GALLERY_SIZE,
    height: GALLERY_SIZE * 0.86,
    borderRadius: 16,
    backgroundColor: "#E5E7EB" },
  policyCard: {
    borderWidth: 1,
    borderColor: "#E5E7EB",
    borderRadius: 16,
    backgroundColor: "#FFFFFF",
    overflow: "hidden" },
  policyRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 14 },
  policyDivider: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: "#E5E7EB" },
  policyCopy: {
    flex: 1 },
  policyTitle: {
    fontSize: 14,
    color: "#111827" },
  policyBody: {
    marginTop: 4,
    fontSize: 13,
    lineHeight: 18,
    color: "#6B7280" },
  topActions: {
    position: "absolute",
    top: 0,
    right: 0,
    left: 0,
    zIndex: 8,
    flexDirection: "row",
    justifyContent: "flex-end",
    paddingHorizontal: 16 },
  topActionsRight: {
    flexDirection: "row",
    gap: 10 },
  overlayBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(0,0,0,0.35)" },
  footerDock: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 5,
    backgroundColor: "#FFFFFF",
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: "#E5E7EB" },
  footerBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingTop: 12,
    gap: 12 },
  footerSport: {
    flex: 1,
    fontSize: 16,
    color: "#111827" },
  bookBtn: {
    borderRadius: 999,
    backgroundColor: "#111111",
    paddingHorizontal: 28,
    paddingVertical: 14 },
  bookBtnFull: {
    flex: 1,
    alignItems: "center" },
  sportModal: {
    flex: 1,
    justifyContent: "flex-end" },
  sportDim: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "rgba(0,0,0,0.55)" },
  sportSheet: {
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    paddingHorizontal: 16,
    paddingTop: 18 },
  sportHead: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 16 },
  sportTitle: {
    fontSize: 18 },
  sportGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 12 },
  sportCard: {
    width: (SCREEN_WIDTH - 16 * 2 - 12) / 2,
    borderRadius: 16,
    paddingHorizontal: 14,
    paddingVertical: 14,
    gap: 6 },
  sportName: {
    fontSize: 16 },
  sportMeta: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4 },
  sportCount: {
    fontSize: 13 },
  bookBtnText: {
    fontSize: 15,
    color: "#FFFFFF" } });
