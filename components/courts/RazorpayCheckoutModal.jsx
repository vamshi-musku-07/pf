import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Modal,
  Pressable,
  StyleSheet,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import Text from "./PlayText";

/** Razorpay header chrome — black to match VYBE, not pink. */
const CHECKOUT_THEME = "#111111";

function loadWebView() {
  try {
    // Native module only exists after a rebuild that includes react-native-webview.
    // eslint-disable-next-line global-require, import/no-extraneous-dependencies
    const mod = require("react-native-webview");
    return mod?.WebView || mod?.default || null;
  } catch {
    return null;
  }
}

const WebView = loadWebView();

function buildCheckoutHtml({
  keyId,
  orderId,
  amountPaise,
  currency,
  name,
  description,
  prefill,
  themeColor,
}) {
  const safe = (v) =>
    JSON.stringify(v == null ? "" : String(v)).replace(/</g, "\\u003c");

  return `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1" />
  <style>
    html, body { margin: 0; padding: 0; background: #FFFFFF; height: 100%; }
    .wrap {
      min-height: 100%;
      display: flex;
      align-items: center;
      justify-content: center;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
      color: #111111;
    }
    .msg { font-size: 15px; opacity: 0.7; text-align: center; padding: 24px; }
  </style>
  <script src="https://checkout.razorpay.com/v1/checkout.js"></script>
</head>
<body>
  <div class="wrap"><div class="msg" id="status">Opening secure checkout…</div></div>
  <script>
    (function () {
      function post(payload) {
        try {
          window.ReactNativeWebView.postMessage(JSON.stringify(payload));
        } catch (e) {}
      }

      var options = {
        key: ${safe(keyId)},
        amount: ${Number(amountPaise) || 0},
        currency: ${safe(currency || "INR")},
        name: ${safe(name || "PlayFlash")},
        description: ${safe(description || "Event tickets")},
        order_id: ${safe(orderId)},
        theme: { color: ${safe(themeColor || CHECKOUT_THEME)} },
        prefill: {
          contact: ${safe(prefill?.contact || "")},
          email: ${safe(prefill?.email || "")},
          name: ${safe(prefill?.name || "")}
        },
        modal: {
          escape: true,
          ondismiss: function () {
            post({ type: "dismiss" });
          }
        },
        handler: function (response) {
          post({
            type: "success",
            razorpay_order_id: response.razorpay_order_id,
            razorpay_payment_id: response.razorpay_payment_id,
            razorpay_signature: response.razorpay_signature
          });
        }
      };

      try {
        var rzp = new Razorpay(options);
        rzp.on("payment.failed", function (response) {
          var err = (response && response.error) || {};
          post({
            type: "failed",
            code: err.code || "PAYMENT_FAILED",
            reason: err.description || err.reason || "Payment failed",
            razorpay_order_id: err.metadata && err.metadata.order_id
              ? err.metadata.order_id
              : ${safe(orderId)}
          });
        });
        rzp.open();
        document.getElementById("status").textContent = "Complete payment in the secure window";
      } catch (e) {
        post({
          type: "failed",
          code: "CHECKOUT_INIT_FAILED",
          reason: (e && e.message) || "Could not open Razorpay"
        });
      }
    })();
  </script>
</body>
</html>`;
}

/**
 * Full-screen Razorpay Checkout via WebView (Expo-safe; no native SDK).
 * If the current native build lacks react-native-webview, shows a rebuild message.
 */
export default function RazorpayCheckoutModal({
  visible,
  order,
  prefill,
  onSuccess,
  onFailure,
  onDismiss,
}) {
  const [ready, setReady] = useState(false);
  const settledRef = useRef(false);

  const html = useMemo(() => {
    if (!order?.razorpayOrderId || !order?.razorpayKeyId) return "";
    return buildCheckoutHtml({
      keyId: order.razorpayKeyId,
      orderId: order.razorpayOrderId,
      amountPaise: order.amountPaise,
      currency: order.currency || "INR",
      name: "PlayFlash",
      description: order.notes?.title || "Court booking",
      prefill,
      themeColor: CHECKOUT_THEME,
    });
  }, [order, prefill]);

  useEffect(() => {
    if (visible) {
      settledRef.current = false;
      setReady(false);
    }
  }, [visible, order?.razorpayOrderId]);

  const settle = useCallback((fn, payload) => {
    if (settledRef.current) return;
    settledRef.current = true;
    fn?.(payload);
  }, []);

  const handleMessage = useCallback(
    (event) => {
      let data;
      try {
        data = JSON.parse(event?.nativeEvent?.data || "{}");
      } catch {
        return;
      }
      if (data.type === "success") {
        settle(onSuccess, data);
        return;
      }
      if (data.type === "failed") {
        settle(onFailure, data);
        return;
      }
      if (data.type === "dismiss") {
        settle(onDismiss, data);
      }
    },
    [onDismiss, onFailure, onSuccess, settle],
  );

  if (!visible || !html) return null;

  if (!WebView) {
    return (
      <Modal visible={visible} animationType="slide" onRequestClose={() => settle(onDismiss)}>
        <SafeAreaView style={styles.root} edges={["top", "left", "right", "bottom"]}>
          <View style={styles.header}>
            <Text style={styles.headerTitle}>Secure payment</Text>
            <Pressable onPress={() => settle(onDismiss)} hitSlop={10} style={styles.closeBtn}>
              <Text style={styles.closeText}>Close</Text>
            </Pressable>
          </View>
          <View style={styles.missingWrap}>
            <Text style={styles.missingTitle}>WebView not in this build</Text>
            <Text style={styles.missingBody}>
              Rebuild the PlayFlash development client so `react-native-webview` is linked,
              then payments will open here.
            </Text>
            <Pressable
              onPress={() =>
                settle(onFailure, {
                  type: "failed",
                  code: "WEBVIEW_MISSING",
                  reason: "react-native-webview is not in the native binary",
                })
              }
              style={styles.missingBtn}
            >
              <Text style={styles.missingBtnText}>Cancel payment</Text>
            </Pressable>
          </View>
        </SafeAreaView>
      </Modal>
    );
  }

  return (
    <Modal
      visible={visible}
      animationType="slide"
      onRequestClose={() => {
        if (!ready) settle(onDismiss);
      }}
      presentationStyle="fullScreen"
      statusBarTranslucent
    >
      <SafeAreaView style={styles.root} edges={["top", "left", "right"]}>
        {!ready ? (
          <View style={styles.header}>
            <Text style={styles.headerTitle}>Secure payment</Text>
            <Pressable onPress={() => settle(onDismiss)} hitSlop={10} style={styles.closeBtn}>
              <Text style={styles.closeText}>Close</Text>
            </Pressable>
          </View>
        ) : null}

        {!ready ? (
          <View style={styles.loading}>
            <ActivityIndicator color="#111111" size="large" />
            <Text style={styles.loadingText}>Preparing Razorpay…</Text>
          </View>
        ) : null}

        <WebView
          originWhitelist={["*"]}
          source={{ html, baseUrl: "https://api.razorpay.com" }}
          onMessage={handleMessage}
          onLoadEnd={() => setReady(true)}
          javaScriptEnabled
          domStorageEnabled
          startInLoadingState
          style={styles.web}
          setSupportMultipleWindows={false}
        />
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: "#FFFFFF",
  },
  header: {
    height: 52,
    paddingHorizontal: 16,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: "#E5E7EB",
    backgroundColor: "#FFFFFF",
  },
  headerTitle: {
    color: "#111111",
    fontSize: 16,
  },
  closeBtn: {
    paddingVertical: 8,
    paddingHorizontal: 4,
  },
  closeText: {
    color: "#111111",
    fontSize: 15,
  },
  loading: {
    ...StyleSheet.absoluteFillObject,
    top: 52,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#FFFFFF",
    zIndex: 2,
  },
  loadingText: {
    marginTop: 12,
    color: "#6B7280",
    fontSize: 14,
  },
  web: {
    flex: 1,
    backgroundColor: "#FFFFFF",
  },
  missingWrap: {
    flex: 1,
    paddingHorizontal: 24,
    justifyContent: "center",
    alignItems: "center",
  },
  missingTitle: {
    fontSize: 18,
    fontWeight: "700",
    color: "#111827",
    textAlign: "center",
  },
  missingBody: {
    marginTop: 10,
    fontSize: 14,
    lineHeight: 20,
    color: "#6B7280",
    textAlign: "center",
  },
  missingBtn: {
    marginTop: 20,
    backgroundColor: "#111827",
    borderRadius: 12,
    paddingHorizontal: 18,
    paddingVertical: 12,
  },
  missingBtnText: {
    color: "#FFFFFF",
    fontWeight: "700",
  },
});
