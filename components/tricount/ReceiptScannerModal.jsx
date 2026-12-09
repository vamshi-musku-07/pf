import { Ionicons } from "@expo/vector-icons";
import { CameraView, useCameraPermissions } from "expo-camera";
import * as ImagePicker from "expo-image-picker";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Dimensions,
  KeyboardAvoidingView,
  Modal,
  Platform,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Svg, { Path } from "react-native-svg";
import * as ImageManipulator from "expo-image-manipulator";
import { ensurePhotoLibraryAccess } from "@/lib/photoLibraryAccess";
import { scanReceiptAPI } from "@/services/TriCountApi";
import { fonts } from "@/constants/typography";

// Keep enough resolution for digit OCR; still capped so uploads stay reliable
const SCAN_MAX_WIDTH = 1600;
const SCAN_JPEG_QUALITY = 0.72;

async function prepareScanBase64(asset) {
  if (!asset?.uri) throw new Error("No image selected");
  const width = Number(asset.width) || 0;
  const height = Number(asset.height) || 0;
  const actions = [];
  if (width > SCAN_MAX_WIDTH) {
    actions.push({ resize: { width: SCAN_MAX_WIDTH } });
  } else if (!width && height > 1600) {
    actions.push({ resize: { height: 1600 } });
  } else if (width <= 0 && height <= 0) {
    // Camera/gallery sometimes omit dimensions — still cap width
    actions.push({ resize: { width: SCAN_MAX_WIDTH } });
  }
  const result = await ImageManipulator.manipulateAsync(asset.uri, actions, {
    compress: SCAN_JPEG_QUALITY,
    format: ImageManipulator.SaveFormat.JPEG,
    base64: true,
  });
  if (!result?.base64) throw new Error("Could not prepare image for scanning");
  return { base64: result.base64, mimeType: "image/jpeg" };
}

function scanErrorMessage(err) {
  const apiMsg = err?.response?.data?.message;
  if (apiMsg) return apiMsg;
  if (err?.code === "ECONNABORTED" || /timeout/i.test(String(err?.message || ""))) {
    return "Scan timed out. Check your connection and try a clearer, closer photo.";
  }
  if (err?.code === "ERR_NETWORK" || err?.message === "Network Error") {
    return "Could not reach the server. Stay on Wi‑Fi with the backend running, then try again.";
  }
  return err?.message || "Could not read receipt.";
}

const { width: SCREEN_W } = Dimensions.get("window");
const PAPER_SIDE_PAD = 22;
const PAPER_W = SCREEN_W - PAPER_SIDE_PAD * 2;

const FONT = {
  heading: fonts.oswaldBold,
  headingSemi: fonts.oswaldSemiBold,
  body: fonts.regular,
  bodyMedium: fonts.medium,
  bodySemi: fonts.semiBold,
  bodyBold: fonts.bold,
};

const CATEGORY_LABELS = {
  food: "Food & Beverages",
  travel: "Travel",
  housing: "Housing",
  entertainment: "Entertainment",
  shopping: "Shopping",
  general: "General",
  other: "Other",
};

const DOT_THOUSANDS_UI = new Set(["IDR", "VND", "PKR", "CLP", "COP"]);

/** Round money for display/storage — whole units for IDR-like currencies. */
export const roundReceiptMoney = (value, currency = "INR") => {
  const n = Number(value);
  if (!Number.isFinite(n)) return 0;
  const c = String(currency || "INR").toUpperCase();
  if (DOT_THOUSANDS_UI.has(c)) return Math.round(n);
  return Math.round(n * 100) / 100;
};

/** Sum line-item prices (each `price` is the line total). */
export const sumReceiptItemPrices = (items = []) =>
  (items || []).reduce((sum, it) => {
    const price = parseFloat(it?.price);
    return sum + (Number.isFinite(price) ? price : 0);
  }, 0);

/**
 * When line items drive the receipt, subtotal = sum(items) and
 * total = subtotal + tax. Returns string fields for the draft.
 */
export const totalsFromReceiptItems = (items, tax, currency = "INR") => {
  const subtotalNum = roundReceiptMoney(sumReceiptItemPrices(items), currency);
  const taxNum = parseFloat(tax);
  const taxSafe = Number.isFinite(taxNum) ? taxNum : 0;
  const amountNum = roundReceiptMoney(subtotalNum + taxSafe, currency);
  return {
    subtotal: subtotalNum ? String(subtotalNum) : items?.length ? "0" : "",
    amount: String(amountNum),
  };
};

const currencySymbol = (code) => {
  const c = String(code || "INR").toUpperCase();
  if (c === "INR") return "₹";
  if (c === "USD") return "$";
  if (c === "EUR") return "€";
  if (c === "GBP") return "£";
  return `${c} `;
};

const formatMoney = (value, code = "INR") => {
  const n = parseFloat(value);
  if (!Number.isFinite(n)) return `${currencySymbol(code)}0`;
  const c = String(code || "INR").toUpperCase();
  const locale = c === "IDR" ? "id-ID" : c === "INR" ? "en-IN" : "en-US";
  const whole = DOT_THOUSANDS_UI.has(c) || n % 1 === 0;
  return `${currencySymbol(code)}${n.toLocaleString(locale, {
    minimumFractionDigits: whole ? 0 : 2,
    maximumFractionDigits: whole ? 0 : 2,
  })}`;
};

const formatDisplayDate = (iso) => {
  if (!iso) return "—";
  const d = new Date(`${String(iso).slice(0, 10)}T12:00:00`);
  if (Number.isNaN(d.getTime())) return String(iso);
  const dd = String(d.getDate()).padStart(2, "0");
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const yyyy = d.getFullYear();
  return `${dd}/${mm}/${yyyy}`;
};

/**
 * Serrated torn-paper edge.
 * edge="bottom" → triangles pointing down
 * edge="top" → triangles pointing up
 */
function PaperCutEdge({ width = PAPER_W, fill = "#FFFFFF", edge = "bottom" }) {
  const step = 12;
  const depth = 10;
  const n = Math.max(10, Math.ceil(width / step));
  let d;
  if (edge === "top") {
    // Flat bottom of SVG strip, zigzags along the top into the blue bg
    d = `M0 ${depth}`;
    for (let i = 0; i < n; i++) {
      const x0 = i * step;
      d += ` L${(x0 + step / 2).toFixed(2)} 0 L${(x0 + step).toFixed(2)} ${depth}`;
    }
    d += ` L${width} ${depth} L0 ${depth} Z`;
  } else {
    d = `M0 0 H${width}`;
    for (let i = 0; i < n; i++) {
      const x = width - i * step;
      d += ` L${(x - step / 2).toFixed(2)} ${depth} L${(x - step).toFixed(2)} 0`;
    }
    d += " Z";
  }
  return (
    <Svg width={width} height={depth}>
      <Path d={d} fill={fill} />
    </Svg>
  );
}

/**
 * Full-screen receipt scanner matching design:
 * 1) Live camera + frame + scanner/upload pill
 * 2) Soft blue review with digital receipt card + Edit / Confirm
 */
export default function ReceiptScannerModal({
  visible,
  onClose,
  onConfirm,
  defaultCurrency = "INR",
}) {
  const insets = useSafeAreaInsets();
  const cameraRef = useRef(null);
  const [permission, requestPermission] = useCameraPermissions();
  const [step, setStep] = useState("camera"); // camera | processing | review | edit
  const [scanning, setScanning] = useState(false);
  const [draft, setDraft] = useState(null);
  const [editDraft, setEditDraft] = useState(null);

  const reset = useCallback(() => {
    setStep("camera");
    setScanning(false);
    setDraft(null);
    setEditDraft(null);
  }, []);

  useEffect(() => {
    if (visible) {
      reset();
      if (!permission?.granted) requestPermission().catch(() => {});
    }
  }, [visible, permission?.granted, requestPermission, reset]);

  const processAsset = useCallback(
    async (asset) => {
      if (!asset?.uri) return;
      setScanning(true);
      setStep("processing");
      try {
        const { base64, mimeType } = await prepareScanBase64(asset);
        const res = await scanReceiptAPI(base64, mimeType);
        const data = res?.data || {};
        const next = {
          description: String(data.description || "").trim(),
          amount: data.amount ? String(data.amount) : "",
          subtotal: data.subtotal ? String(data.subtotal) : "",
          tax: data.tax ? String(data.tax) : "",
          category: data.category || "general",
          categoryLabel:
            data.categoryLabel || CATEGORY_LABELS[data.category] || "General",
          date: data.date || "",
          paymentMethod: data.paymentMethod || "",
          currency: data.currency || defaultCurrency,
          items: Array.isArray(data.items) ? data.items : [],
        };
        if (!next.amount && !next.description && !next.items.length) {
          throw new Error("Could not read this receipt. Try again with better lighting.");
        }
        setDraft(next);
        setEditDraft(next);
        setStep("review");
      } catch (err) {
        Alert.alert("Scan Failed", scanErrorMessage(err));
        setStep("camera");
      } finally {
        setScanning(false);
      }
    },
    [defaultCurrency]
  );

  const capturePhoto = useCallback(async () => {
    if (scanning) return;
    try {
      if (!permission?.granted) {
        const res = await requestPermission();
        if (!res?.granted) {
          return Alert.alert("Permission needed", "Please allow camera access to scan receipts.");
        }
      }
      const photo = await cameraRef.current?.takePictureAsync?.({
        quality: 0.6,
        skipProcessing: false,
      });
      if (photo?.uri) await processAsset(photo);
    } catch (err) {
      Alert.alert("Camera Error", err?.message || "Could not capture photo.");
    }
  }, [permission?.granted, processAsset, requestPermission, scanning]);

  const uploadFromGallery = useCallback(async () => {
    if (scanning) return;
    try {
      if (!(await ensurePhotoLibraryAccess())) {
        return Alert.alert("Permission needed", "Please allow access to your photos.");
      }
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: "images",
        allowsEditing: false,
        quality: 0.6,
      });
      if (!result.canceled && result.assets?.length) {
        await processAsset(result.assets[0]);
      }
    } catch (err) {
      Alert.alert("Upload Failed", err?.message || "Could not open gallery.");
    }
  }, [processAsset, scanning]);

  const handleConfirm = useCallback(() => {
    if (!draft) return;
    onConfirm?.(draft);
    reset();
  }, [draft, onConfirm, reset]);

  const editCurrency = editDraft?.currency || defaultCurrency;

  /** Patch line items and keep subtotal/total in sync with item prices + tax. */
  const updateEditItems = useCallback(
    (mutator) => {
      setEditDraft((p) => {
        if (!p) return p;
        const items = mutator([...(p.items || [])]);
        const currency = p.currency || defaultCurrency;
        const totals = totalsFromReceiptItems(items, p.tax, currency);
        return { ...p, items, ...totals };
      });
    },
    [defaultCurrency]
  );

  const handleSaveEdit = useCallback(() => {
    if (!editDraft) return;
    const cleanedItems = (editDraft.items || [])
      .map((it) => ({
        qty: it.qty === "" || it.qty == null ? null : Number(it.qty),
        name: String(it.name || "").trim(),
        price: String(it.price || "").replace(/[^0-9.]/g, ""),
      }))
      .filter((it) => it.name || it.price);
    const currency = editDraft.currency || defaultCurrency;
    const tax = String(editDraft.tax || "").replace(/[^0-9.]/g, "");
    // Prefer item-driven totals whenever there are line items
    const totals = cleanedItems.length
      ? totalsFromReceiptItems(cleanedItems, tax, currency)
      : {
          subtotal: String(editDraft.subtotal || "").replace(/[^0-9.]/g, ""),
          amount: String(editDraft.amount || "").replace(/[^0-9.]/g, ""),
        };
    const next = {
      ...editDraft,
      description: String(editDraft.description || "").trim(),
      tax,
      ...totals,
      paymentMethod: String(editDraft.paymentMethod || "").trim(),
      items: cleanedItems,
      categoryLabel:
        editDraft.categoryLabel ||
        CATEGORY_LABELS[editDraft.category] ||
        "General",
    };
    setDraft(next);
    setEditDraft(next);
    setStep("review");
  }, [editDraft, defaultCurrency]);

  const code = draft?.currency || defaultCurrency;

  const cameraBody = useMemo(() => {
    if (!permission) {
      return (
        <View style={styles.centerFill}>
          <ActivityIndicator color="#fff" />
        </View>
      );
    }
    if (!permission.granted) {
      return (
        <View style={styles.centerFill}>
          <Text style={styles.permTitle}>Camera access needed</Text>
          <Text style={styles.permBody}>Allow camera to scan receipts live.</Text>
          <TouchableOpacity style={styles.permBtn} onPress={requestPermission}>
            <Text style={styles.permBtnText}>Allow Camera</Text>
          </TouchableOpacity>
        </View>
      );
    }
    return (
      <CameraView ref={cameraRef} style={StyleSheet.absoluteFillObject} facing="back" />
    );
  }, [permission, requestPermission]);

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="fullScreen"
      onRequestClose={onClose}
      statusBarTranslucent
    >
      <StatusBar barStyle={step === "camera" || step === "processing" ? "light-content" : "dark-content"} />

      {(step === "camera" || step === "processing") && (
        <View style={styles.cameraRoot}>
          {cameraBody}

          <View style={[styles.cameraTopBar, { paddingTop: insets.top + 8 }]}>
            <TouchableOpacity
              onPress={onClose}
              style={styles.camTopBtn}
              activeOpacity={0.85}
              hitSlop={8}
            >
              <Ionicons name="close" size={26} color="#fff" />
            </TouchableOpacity>
            <Text style={styles.camTitle}>Camera</Text>
            <View style={{ width: 42 }} />
          </View>

          <View style={[styles.cameraBottomBar, { paddingBottom: Math.max(insets.bottom, 20) }]}>
            <TouchableOpacity
              onPress={uploadFromGallery}
              disabled={scanning}
              style={styles.galleryBtn}
              activeOpacity={0.85}
            >
              <Ionicons name="images-outline" size={26} color="#fff" />
            </TouchableOpacity>

            <TouchableOpacity
              onPress={capturePhoto}
              disabled={scanning}
              style={styles.shutterOuter}
              activeOpacity={0.85}
            >
              <View style={styles.shutterInner}>
                {scanning ? <ActivityIndicator color="#111" /> : null}
              </View>
            </TouchableOpacity>

            <View style={{ width: 48 }} />
          </View>

          {step === "processing" && (
            <View style={styles.processingOverlay}>
              <ActivityIndicator size="large" color="#fff" />
              <Text style={styles.processingText}>Reading receipt…</Text>
            </View>
          )}
        </View>
      )}

      {(step === "review" || step === "edit") && draft && (
        <LinearGradient
          colors={["#6F8FE8", "#8AA6EE", "#C5D6F7", "#EEF3FB"]}
          locations={[0, 0.22, 0.55, 1]}
          style={styles.reviewRoot}
        >
          <Text
            pointerEvents="none"
            style={[styles.receiptWatermark, { top: insets.top + 72 }]}
          >
            Receipt
          </Text>

          <KeyboardAvoidingView
            style={{ flex: 1 }}
            behavior={Platform.OS === "ios" ? "padding" : undefined}
          >
            <ScrollView
              contentContainerStyle={{
                flexGrow: 1,
                paddingHorizontal: PAPER_SIDE_PAD,
                paddingTop: insets.top + 36,
                paddingBottom: 140 + insets.bottom,
                justifyContent: "center",
                alignItems: "center",
              }}
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
            >
              <View style={styles.paperStack}>
                <PaperCutEdge width={PAPER_W} fill="#FFFFFF" edge="top" />
                <View style={styles.receiptCard}>
                  {step === "review" ? (
                    <>
                      <Text style={styles.merchant}>{draft.description || "Receipt"}</Text>
                      <Text style={styles.categoryLabel}>{draft.categoryLabel}</Text>

                      <View style={styles.metaRow}>
                        <Text style={styles.metaKey}>Date</Text>
                        <Text style={styles.metaVal}>{formatDisplayDate(draft.date)}</Text>
                      </View>
                      <View style={styles.metaRow}>
                        <Text style={styles.metaKey}>Payment Method</Text>
                        <Text style={styles.metaVal}>{draft.paymentMethod || "—"}</Text>
                      </View>

                      <View style={styles.hairline} />

                      {(draft.items || []).length > 0 ? (
                        draft.items.map((it, idx) => (
                          <View key={`${it.name}-${idx}`} style={styles.itemRow}>
                            <Text style={styles.itemName} numberOfLines={2}>
                              {[it.qty != null && it.qty !== "" ? String(it.qty) : null, it.name]
                                .filter(Boolean)
                                .join(" ")}
                            </Text>
                            <Text style={styles.itemPrice}>{formatMoney(it.price, code)}</Text>
                          </View>
                        ))
                      ) : (
                        <Text style={styles.emptyItems}>No line items detected</Text>
                      )}

                      <View style={[styles.hairline, { marginTop: 10 }]} />

                      {!!draft.subtotal && (
                        <View style={styles.itemRow}>
                          <Text style={styles.sumLabel}>Subtotal</Text>
                          <Text style={styles.sumVal}>{formatMoney(draft.subtotal, code)}</Text>
                        </View>
                      )}
                      {!!draft.tax && (
                        <View style={styles.itemRow}>
                          <Text style={styles.sumLabel}>Tax</Text>
                          <Text style={styles.sumVal}>{formatMoney(draft.tax, code)}</Text>
                        </View>
                      )}
                      <View style={[styles.itemRow, { marginTop: 8, alignItems: "flex-end" }]}>
                        <Text style={styles.sumLabel}>Total</Text>
                        <Text style={styles.totalVal}>{formatMoney(draft.amount, code)}</Text>
                      </View>
                    </>
                  ) : (
                    <>
                      <Text style={styles.editSection}>Merchant</Text>
                      <TextInput
                        value={editDraft?.description || ""}
                        onChangeText={(v) => setEditDraft((p) => ({ ...p, description: v }))}
                        style={styles.editInput}
                        placeholder="Merchant name"
                        placeholderTextColor="#9CA3AF"
                      />
                      <Text style={styles.editSection}>Category label</Text>
                      <TextInput
                        value={editDraft?.categoryLabel || ""}
                        onChangeText={(v) => setEditDraft((p) => ({ ...p, categoryLabel: v }))}
                        style={styles.editInput}
                        placeholder="Food & Beverages"
                        placeholderTextColor="#9CA3AF"
                      />
                      <Text style={styles.editSection}>Date (YYYY-MM-DD)</Text>
                      <TextInput
                        value={editDraft?.date || ""}
                        onChangeText={(v) => setEditDraft((p) => ({ ...p, date: v }))}
                        style={styles.editInput}
                        placeholder="2025-05-25"
                        placeholderTextColor="#9CA3AF"
                        autoCapitalize="none"
                      />
                      <Text style={styles.editSection}>Payment method</Text>
                      <TextInput
                        value={editDraft?.paymentMethod || ""}
                        onChangeText={(v) => setEditDraft((p) => ({ ...p, paymentMethod: v }))}
                        style={styles.editInput}
                        placeholder="Credit Card"
                        placeholderTextColor="#9CA3AF"
                      />
                      <Text style={[styles.editSection, { marginTop: 4 }]}>Line items</Text>
                      <Text style={styles.editHint}>
                        Subtotal and total update automatically when you change items or tax.
                      </Text>
                      {(editDraft?.items || []).map((it, idx) => (
                        <View key={`edit-${idx}`} style={styles.editItemRow}>
                          <TextInput
                            value={it.qty != null ? String(it.qty) : ""}
                            onChangeText={(v) =>
                              updateEditItems((items) => {
                                items[idx] = {
                                  ...items[idx],
                                  qty: v.replace(/[^0-9.]/g, ""),
                                };
                                return items;
                              })
                            }
                            style={[styles.editInput, { width: 48, marginRight: 8 }]}
                            keyboardType="decimal-pad"
                            placeholder="1"
                            placeholderTextColor="#9CA3AF"
                          />
                          <TextInput
                            value={it.name || ""}
                            onChangeText={(v) =>
                              updateEditItems((items) => {
                                items[idx] = { ...items[idx], name: v };
                                return items;
                              })
                            }
                            style={[styles.editInput, { flex: 1, marginRight: 8 }]}
                            placeholder="Item"
                            placeholderTextColor="#9CA3AF"
                          />
                          <TextInput
                            value={it.price != null ? String(it.price) : ""}
                            onChangeText={(v) =>
                              updateEditItems((items) => {
                                items[idx] = {
                                  ...items[idx],
                                  price: v.replace(/[^0-9.]/g, ""),
                                };
                                return items;
                              })
                            }
                            style={[styles.editInput, { width: 72, marginRight: 6 }]}
                            keyboardType="decimal-pad"
                            placeholder="0"
                            placeholderTextColor="#9CA3AF"
                          />
                          <TouchableOpacity
                            onPress={() =>
                              updateEditItems((items) => items.filter((_, i) => i !== idx))
                            }
                            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                            accessibilityLabel="Remove item"
                          >
                            <Ionicons name="trash-outline" size={18} color="#9CA3AF" />
                          </TouchableOpacity>
                        </View>
                      ))}
                      <TouchableOpacity
                        onPress={() =>
                          updateEditItems((items) => [
                            ...items,
                            { qty: "1", name: "", price: "" },
                          ])
                        }
                        style={{ marginTop: 8, alignSelf: "flex-start" }}
                      >
                        <Text style={{ color: "#2563EB", fontFamily: FONT.bodySemi }}>
                          + Add item
                        </Text>
                      </TouchableOpacity>

                      <Text style={[styles.editSection, { marginTop: 16 }]}>Tax</Text>
                      <TextInput
                        value={editDraft?.tax || ""}
                        onChangeText={(v) => {
                          const tax = v.replace(/[^0-9.]/g, "");
                          setEditDraft((p) => {
                            if (!p) return p;
                            const currency = p.currency || defaultCurrency;
                            if ((p.items || []).length) {
                              const totals = totalsFromReceiptItems(p.items, tax, currency);
                              return { ...p, tax, ...totals };
                            }
                            const sub = parseFloat(p.subtotal) || 0;
                            const taxN = parseFloat(tax) || 0;
                            return {
                              ...p,
                              tax,
                              amount: String(roundReceiptMoney(sub + taxN, currency)),
                            };
                          });
                        }}
                        style={styles.editInput}
                        keyboardType="decimal-pad"
                        placeholder="0"
                        placeholderTextColor="#9CA3AF"
                      />
                      <Text style={styles.editSection}>Subtotal</Text>
                      <TextInput
                        value={editDraft?.subtotal || ""}
                        onChangeText={(v) => {
                          const subtotal = v.replace(/[^0-9.]/g, "");
                          setEditDraft((p) => {
                            if (!p) return p;
                            // Manual subtotal override — still keep total = subtotal + tax
                            const currency = p.currency || defaultCurrency;
                            const taxN = parseFloat(p.tax) || 0;
                            const subN = parseFloat(subtotal) || 0;
                            return {
                              ...p,
                              subtotal,
                              amount: String(roundReceiptMoney(subN + taxN, currency)),
                            };
                          });
                        }}
                        style={styles.editInput}
                        keyboardType="decimal-pad"
                        placeholder="0"
                        placeholderTextColor="#9CA3AF"
                      />
                      <Text style={styles.editSection}>Total</Text>
                      <TextInput
                        value={editDraft?.amount || ""}
                        onChangeText={(v) =>
                          setEditDraft((p) => ({
                            ...p,
                            amount: v.replace(/[^0-9.]/g, ""),
                          }))
                        }
                        style={styles.editInput}
                        keyboardType="decimal-pad"
                        placeholder="0"
                        placeholderTextColor="#9CA3AF"
                      />
                      {(editDraft?.items || []).length > 0 && (
                        <Text style={styles.editHint}>
                          Live total:{" "}
                          {formatMoney(
                            totalsFromReceiptItems(
                              editDraft.items,
                              editDraft.tax,
                              editCurrency
                            ).amount,
                            editCurrency
                          )}
                        </Text>
                      )}
                    </>
                  )}
                </View>
                <PaperCutEdge width={PAPER_W} fill="#FFFFFF" edge="bottom" />
              </View>
            </ScrollView>
          </KeyboardAvoidingView>

          <View style={[styles.reviewDockWrap, { paddingBottom: Math.max(insets.bottom, 14) }]}>
            <View style={styles.reviewDock}>
              <TouchableOpacity
                onPress={() => {
                  if (step === "edit") {
                    setEditDraft(draft);
                    setStep("review");
                  } else {
                    setStep("camera");
                  }
                }}
                style={styles.dockBack}
                activeOpacity={0.85}
              >
                <Ionicons name="arrow-back" size={22} color="#111" />
              </TouchableOpacity>

              {step === "review" ? (
                <TouchableOpacity
                  onPress={() => {
                    setEditDraft(draft);
                    setStep("edit");
                  }}
                  style={styles.editPill}
                  activeOpacity={0.85}
                >
                  <Ionicons name="pencil" size={16} color="#111" />
                  <Text style={styles.editPillText}>Edit</Text>
                </TouchableOpacity>
              ) : (
                <TouchableOpacity onPress={handleSaveEdit} style={styles.editPill} activeOpacity={0.85}>
                  <Ionicons name="checkmark" size={16} color="#111" />
                  <Text style={styles.editPillText}>Save</Text>
                </TouchableOpacity>
              )}

              <TouchableOpacity
                onPress={step === "edit" ? handleSaveEdit : handleConfirm}
                style={styles.confirmBtn}
                activeOpacity={0.85}
              >
                <Ionicons name="checkmark" size={26} color="#fff" />
              </TouchableOpacity>
            </View>
          </View>
        </LinearGradient>
      )}
    </Modal>
  );
}

const styles = StyleSheet.create({
  cameraRoot: {
    flex: 1,
    backgroundColor: "#000",
  },
  cameraTopBar: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    paddingHorizontal: 14,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  camTopBtn: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(0,0,0,0.35)",
  },
  camTitle: {
    color: "#fff",
    fontFamily: FONT.headingSemi,
    fontSize: 18,
  },
  cameraBottomBar: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: 28,
    paddingTop: 16,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: "rgba(0,0,0,0.35)",
  },
  galleryBtn: {
    width: 48,
    height: 48,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(255,255,255,0.12)",
  },
  shutterOuter: {
    width: 76,
    height: 76,
    borderRadius: 38,
    borderWidth: 4,
    borderColor: "#fff",
    alignItems: "center",
    justifyContent: "center",
  },
  shutterInner: {
    width: 62,
    height: 62,
    borderRadius: 31,
    backgroundColor: "#fff",
    alignItems: "center",
    justifyContent: "center",
  },
  processingOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "rgba(0,0,0,0.45)",
    alignItems: "center",
    justifyContent: "center",
    gap: 12,
  },
  processingText: {
    color: "#fff",
    fontFamily: FONT.headingSemi,
    fontSize: 16,
  },
  centerFill: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#111",
    paddingHorizontal: 28,
  },
  permTitle: {
    color: "#fff",
    fontFamily: FONT.heading,
    fontSize: 22,
    marginBottom: 8,
  },
  permBody: {
    color: "#9CA3AF",
    fontFamily: FONT.body,
    textAlign: "center",
    marginBottom: 18,
  },
  permBtn: {
    backgroundColor: "#00BAF2",
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderRadius: 24,
  },
  permBtnText: {
    color: "#fff",
    fontFamily: FONT.headingSemi,
    fontSize: 15,
  },
  reviewRoot: {
    flex: 1,
  },
  receiptWatermark: {
    position: "absolute",
    left: 0,
    right: 0,
    textAlign: "center",
    fontFamily: FONT.heading,
    fontSize: 72,
    color: "rgba(255,255,255,0.28)",
    letterSpacing: 1,
    zIndex: 0,
  },
  paperStack: {
    width: PAPER_W,
    zIndex: 1,
    shadowColor: "#1E3A5F",
    shadowOpacity: 0.18,
    shadowRadius: 20,
    shadowOffset: { width: 0, height: 12 },
    elevation: 8,
  },
  receiptCard: {
    width: "100%",
    backgroundColor: "#FFFFFF",
    paddingHorizontal: 24,
    paddingTop: 18,
    paddingBottom: 14,
  },
  merchant: {
    fontSize: 30,
    fontFamily: FONT.heading,
    color: "#111827",
    marginBottom: 4,
    letterSpacing: 0.2,
  },
  categoryLabel: {
    fontSize: 14,
    fontFamily: FONT.bodyMedium,
    color: "#6B7280",
    marginBottom: 20,
  },
  metaRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginBottom: 8,
  },
  metaKey: {
    color: "#6B7280",
    fontSize: 14,
    fontFamily: FONT.body,
  },
  metaVal: {
    color: "#111827",
    fontSize: 14,
    fontFamily: FONT.bodySemi,
  },
  hairline: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: "#E5E7EB",
    marginVertical: 14,
  },
  itemRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: 12,
    marginBottom: 10,
  },
  itemName: {
    flex: 1,
    color: "#374151",
    fontSize: 14,
    lineHeight: 20,
    fontFamily: FONT.body,
  },
  itemPrice: {
    color: "#111827",
    fontSize: 14,
    fontFamily: FONT.bodySemi,
  },
  emptyItems: {
    color: "#9CA3AF",
    fontSize: 13,
    fontFamily: FONT.body,
    fontStyle: "italic",
  },
  sumLabel: {
    color: "#6B7280",
    fontSize: 14,
    fontFamily: FONT.body,
  },
  sumVal: {
    color: "#111827",
    fontSize: 14,
    fontFamily: FONT.bodySemi,
  },
  totalVal: {
    color: "#111827",
    fontSize: 28,
    fontFamily: FONT.heading,
    lineHeight: 32,
  },
  reviewDockWrap: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: 18,
    paddingTop: 10,
  },
  reviewDock: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#fff",
    borderRadius: 40,
    paddingVertical: 10,
    paddingHorizontal: 12,
    shadowColor: "#0F172A",
    shadowOpacity: 0.12,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 6 },
    elevation: 6,
    gap: 10,
  },
  dockBack: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: "#F3F4F6",
    alignItems: "center",
    justifyContent: "center",
  },
  editPill: {
    flex: 1,
    height: 48,
    borderRadius: 24,
    backgroundColor: "#F3F4F6",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },
  editPillText: {
    color: "#111",
    fontSize: 16,
    fontFamily: FONT.headingSemi,
  },
  confirmBtn: {
    width: 54,
    height: 54,
    borderRadius: 27,
    backgroundColor: "#111827",
    alignItems: "center",
    justifyContent: "center",
  },
  editSection: {
    color: "#6B7280",
    fontSize: 12,
    fontFamily: FONT.headingSemi,
    marginBottom: 6,
    marginTop: 8,
  },
  editHint: {
    color: "#9CA3AF",
    fontSize: 12,
    fontFamily: FONT.body,
    marginBottom: 10,
    lineHeight: 16,
  },
  editInput: {
    backgroundColor: "#F3F4F6",
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    color: "#111",
    fontSize: 15,
    fontFamily: FONT.body,
    marginBottom: 4,
  },
  editItemRow: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 6,
  },
});
