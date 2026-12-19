import { type ComponentType, forwardRef, type Ref, useCallback, useEffect, useImperativeHandle, useRef, useState } from "react";
import { ActivityIndicator, BackHandler, Linking, Pressable, StyleSheet, Text, View } from "react-native";
import * as WebBrowser from "expo-web-browser";
import { WebView as WebViewBase, type WebViewMessageEvent, type WebViewNavigation } from "react-native-webview";
import type { AndroidWebViewProps } from "react-native-webview/lib/WebViewTypes";
import { openAuthTab } from "./auth";
import { API_BASE } from "./config";
import { colors } from "./theme";

// The whole web vault (Today, Vault, Ask, Captures, notes, meetings, calendar) inside the app, so the
// phone has one Mynd. The app's session is handed to the page before it loads (the site keeps its
// session in localStorage, components/token.ts), so there is no second sign-in. Google pages never
// open in here (Google blocks sign-in inside WebViews): they open in a browser tab and come back by a
// mynd:// link. Other sites open in the browser.

export type VaultMessage = { type: "capture"; mode?: "thought" | "meeting" } | { type: "signOut" } | { type: "signedOut" };
// The package's combined iOS/Android/Windows prop types collapse under this TypeScript; the app is
// Android-only, so it is typed against the Android props.
type WebViewHandle = { goBack(): void; reload(): void; injectJavaScript(script: string): void };
const WebView = WebViewBase as unknown as ComponentType<AndroidWebViewProps & { ref?: Ref<WebViewHandle> }>;

export type VaultHandle = { clearSession(): void; restoreSession(): void; reload(): void };

const ORIGIN = new URL(API_BASE).origin;

function beforeLoad(token: string): string {
  return `(function(){
  if (location.origin !== ${JSON.stringify(ORIGIN)}) return;
  window.MyndNative = { inApp: true };
  try { localStorage.setItem("SECRET_TOKEN", ${JSON.stringify(token)}); } catch (e) {}
  // Pull down at the top of the page to refresh.
  var startY = null;
  addEventListener("touchstart", function (e) { startY = window.scrollY <= 0 ? e.touches[0].clientY : null; }, { passive: true });
  addEventListener("touchend", function (e) {
    if (startY !== null && window.scrollY <= 0 && e.changedTouches[0].clientY - startY > 140)
      window.ReactNativeWebView.postMessage(JSON.stringify({ type: "refresh" }));
    startY = null;
  }, { passive: true });
})(); true;`;
}

type Props = { token: string; onMessage(message: VaultMessage): void };

export const Vault = forwardRef<VaultHandle, Props>(function Vault({ token, onMessage }, ref) {
  const web = useRef<WebViewHandle>(null);
  const canGoBack = useRef(false);
  const [failed, setFailed] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [source, setSource] = useState({ uri: `${API_BASE}/` });

  const go = useCallback((path: string) => { setFailed(null); setSource({ uri: `${API_BASE}${path}` }); }, []);
  const reload = useCallback(() => { setFailed(null); setLoading(true); web.current?.reload(); }, []);

  useImperativeHandle(ref, () => ({
    clearSession: () => web.current?.injectJavaScript(`try{localStorage.removeItem("SECRET_TOKEN")}catch(e){} true;`),
    // The page lost the session but the app's is still good: hand it over again.
    restoreSession: () => web.current?.injectJavaScript(
      `try{localStorage.setItem("SECRET_TOKEN",${JSON.stringify(token)})}catch(e){} location.reload(); true;`),
    reload,
  }), [reload, token]);

  // Android back goes back in the page's history first.
  useEffect(() => {
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      if (!canGoBack.current) return false;
      web.current?.goBack();
      return true;
    });
    return () => sub.remove();
  }, []);

  // Calendar connect (B7) started in here: the consent runs in a browser tab and returns to the app.
  const openCalendarConsent = useCallback(async (url: string) => {
    const back = await openAuthTab(url, "mynd://calendar");
    const result = back ? new URLSearchParams(back.split("?")[1]?.split("#")[0] ?? "").get("result") : "cancelled";
    go(`/calendar?${new URLSearchParams({ result: result ?? "failed" }).toString()}`);
  }, [go]);

  const shouldLoad = useCallback((request: WebViewNavigation) => {
    const url = request.url;
    if (url.startsWith("about:") || url.startsWith("data:") || url.startsWith("blob:")) return true;
    let target: URL;
    try { target = new URL(url); } catch { return false; }
    if (target.origin === ORIGIN) {
      if (target.pathname.startsWith("/api/auth/google/calendar-app")) { void openCalendarConsent(url); return false; }
      // The site's own Google sign-in: in the app, sign-in is the app's (back to its sign-in screen).
      if (target.pathname.startsWith("/api/auth/google/")) { onMessage({ type: "signedOut" }); return false; }
      return true;
    }
    if (target.hostname === "accounts.google.com") { void WebBrowser.openBrowserAsync(url); return false; }
    if (target.protocol === "http:" || target.protocol === "https:" || target.protocol === "mailto:" || target.protocol === "tel:") {
      void Linking.openURL(url).catch(() => {});
    }
    return false;
  }, [onMessage, openCalendarConsent]);

  const message = useCallback((event: WebViewMessageEvent) => {
    let data: { type?: string; mode?: string };
    try { data = JSON.parse(event.nativeEvent.data); } catch { return; }
    if (data.type === "refresh") { setRefreshing(true); web.current?.reload(); return; }
    if (data.type === "capture") onMessage({ type: "capture", mode: data.mode === "meeting" ? "meeting" : "thought" });
    else if (data.type === "signOut" || data.type === "signedOut") onMessage({ type: data.type });
  }, [onMessage]);

  return (
    <View style={styles.screen}>
      <WebView
        ref={web}
        source={source}
        style={styles.web}
        originWhitelist={["https://*", "http://*", "about:*", "data:*", "blob:*"]}
        injectedJavaScriptBeforeContentLoaded={beforeLoad(token)}
        injectedJavaScriptBeforeContentLoadedForMainFrameOnly
        onShouldStartLoadWithRequest={shouldLoad}
        onMessage={message}
        onNavigationStateChange={(state: WebViewNavigation) => { canGoBack.current = state.canGoBack; }}
        onLoadStart={() => setLoading(true)}
        onLoadEnd={() => { setLoading(false); setRefreshing(false); }}
        onError={(event) => { setFailed(event.nativeEvent.description || "The page didn't load."); setRefreshing(false); }}
        onHttpError={(event) => {
          if (event.nativeEvent.statusCode >= 500 && event.nativeEvent.url.replace(/\/$/, "") === source.uri.replace(/\/$/, ""))
            setFailed(`Mynd answered ${event.nativeEvent.statusCode}.`);
        }}
        onRenderProcessGone={() => setFailed("The page stopped.")}
        setSupportMultipleWindows={false}
        domStorageEnabled
        javaScriptEnabled
        mediaPlaybackRequiresUserAction
        overScrollMode="never"
      />
      {(loading && !failed) || refreshing ? (
        <View style={styles.loading} pointerEvents="none"><ActivityIndicator color={colors.violet} /></View>
      ) : null}
      {failed ? (
        <View style={styles.error}>
          <Text style={styles.errorTitle}>Can't reach Mynd</Text>
          <Text style={styles.errorBody}>Check the connection, then try again. Recordings are kept on this phone either way. ({failed})</Text>
          <Pressable onPress={reload} style={styles.retry} accessibilityRole="button">
            <Text style={styles.retryText}>Retry</Text>
          </Pressable>
        </View>
      ) : null}
    </View>
  );
});

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  web: { flex: 1, backgroundColor: colors.background },
  loading: { position: "absolute", top: 12, alignSelf: "center", backgroundColor: colors.white, borderRadius: 16, padding: 6 },
  error: { ...StyleSheet.absoluteFill, backgroundColor: colors.background, padding: 24, justifyContent: "center", gap: 12 },
  errorTitle: { fontSize: 22, fontWeight: "600", color: colors.ink },
  errorBody: { fontSize: 15, lineHeight: 22, color: colors.body },
  retry: { alignSelf: "flex-start", minHeight: 48, paddingHorizontal: 24, borderRadius: 12, backgroundColor: colors.ink, justifyContent: "center", marginTop: 8 },
  retryText: { color: colors.white, fontSize: 16, fontWeight: "600" },
});
