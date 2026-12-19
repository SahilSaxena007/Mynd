import { StatusBar } from "expo-status-bar";
import { useEffect, useState } from "react";
import { AppState, Linking, View } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { Share, type SharedText } from "./modules/mynd-recorder";
import { loadCredential, onSignedOut, resumeSignIn } from "./src/auth";
import { Home } from "./src/Home";
import { ShareCard } from "./src/ShareCard";
import { colors } from "./src/theme";
import { googleMessages, Unlock } from "./src/Unlock";

export default function App() {
  const [state, setState] = useState<"loading" | "locked" | "ready">("loading");
  const [notice, setNotice] = useState<string | null>(null);
  // A link from Android's Share menu waits here until the app is signed in.
  const [shared, setShared] = useState<SharedText | null>(null);

  useEffect(() => {
    void (async () => {
      // Launched by the sign-in link (Android restarted the app while the Google tab was open).
      const resumed = await resumeSignIn((await Linking.getInitialURL().catch(() => null)) ?? null).catch(() => "failed" as const);
      if (resumed && resumed !== "ok" && resumed !== "cancelled") setNotice(googleMessages[resumed]);
      const credential = await loadCredential().catch(() => null);
      setState(credential ? "ready" : "locked");
    })();
    return onSignedOut(() => setState("locked"));
  }, []);

  useEffect(() => {
    if (!Share) return;
    const take = () => { const found = Share?.take(); if (found) setShared(found); };
    take();
    const onShare = Share.addListener("onShare", take);
    const onActive = AppState.addEventListener("change", (s) => { if (s === "active") take(); });
    return () => { onShare.remove(); onActive.remove(); };
  }, []);

  return (
    <SafeAreaProvider>
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <StatusBar style="dark" />
      {state === "ready" ? <Home /> : state === "locked" ? <Unlock notice={notice} onDone={() => setState("ready")} /> : null}
      {state === "ready" && shared ? <ShareCard shared={shared} onClose={() => setShared(null)} /> : null}
    </View>
    </SafeAreaProvider>
  );
}
