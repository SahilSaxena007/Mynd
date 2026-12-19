import { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, Animated, AppState, Pressable, StyleSheet, Text, View } from "react-native";
import * as Haptics from "expo-haptics";
import { Recorder, type PendingRecording } from "../modules/mynd-recorder";
import { fileRecording, FileError, type Mode } from "./api";
import { checkSession, credentialRejected, loadCredential, signOut } from "./auth";
import { CaptureSheet } from "./CaptureSheet";
import { colors } from "./theme";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useCapture, type PendingMeta } from "./useCapture";
import { Vault, type VaultHandle, type VaultMessage } from "./Vault";

function readMeta(raw: string | null): PendingMeta {
  try {
    const meta = raw ? JSON.parse(raw) as Partial<PendingMeta> : {};
    return { mode: meta.mode === "meeting" ? "meeting" : "thought", typed: Array.isArray(meta.typed) ? meta.typed : [], startedAt: meta.startedAt ?? "" };
  } catch {
    return { mode: "thought", typed: [], startedAt: "" };
  }
}

function minutes(seconds: number) {
  return seconds < 60 ? `${Math.max(1, Math.round(seconds))} s` : `${Math.round(seconds / 60)} min`;
}

export function Home() {
  const [pending, setPending] = useState<PendingRecording[]>([]);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const insets = useSafeAreaInsets();
  const [token, setToken] = useState<string | null>(null);
  const vault = useRef<VaultHandle>(null);

  const refresh = useCallback(() => { setPending(Recorder?.listPending() ?? []); }, []);
  const capture = useCapture(refresh);

  useEffect(() => {
    void loadCredential().then((c) => setToken(c?.token ?? null));
    refresh();
    capture.resumeIfRecording();
    const sub = AppState.addEventListener("change", (state) => { if (state === "active") refresh(); });
    return () => sub.remove();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Recordings that did not reach Mynd yet (offline, or the app closed): sent oldest first. One the
  // server can never accept (nothing heard, not a valid recording) is set aside with the filed ones
  // (still on the phone, never deleted), so it does not sit in the banner for ever.
  const fileAll = async () => {
    setBusy(true); setNotice(null);
    let filed = 0, setAside = 0;
    let failure: string | null = null;
    for (const item of pending) {
      const meta = readMeta(item.meta);
      try {
        await fileRecording(item.uri, meta.mode as Mode, meta.typed);
        Recorder?.markFiled(item.path);
        filed++;
      } catch (e) {
        if (e instanceof FileError && e.unfileable) { Recorder?.markFiled(item.path); setAside++; continue; }
        failure = e instanceof FileError ? e.message : `Could not file it (${e instanceof Error ? e.message : String(e)}). It is still saved on this phone.`;
        break;
      }
    }
    setBusy(false);
    refresh();
    if (filed) vault.current?.reload();
    const done = [filed ? `Filed ${filed}` : "", setAside ? `${setAside} had nothing to file` : ""].filter(Boolean).join(" · ");
    if (failure) setNotice(done ? `${done}. ${failure}` : failure);
    else if (done) flash(`${done}.`);
  };

  // A short "Filed" that fades out by itself.
  const fade = useRef(new Animated.Value(1)).current;
  const [flashText, setFlashText] = useState<string | null>(null);
  const flash = (text: string) => {
    setFlashText(text); fade.setValue(1);
    Animated.sequence([Animated.delay(1800), Animated.timing(fade, { toValue: 0, duration: 400, useNativeDriver: true })])
      .start(({ finished }) => { if (finished) setFlashText(null); });
  };

  // × hides the banner until a recording that was not there at the time appears.
  const [dismissed, setDismissed] = useState<Set<string> | null>(null);
  const hidden = dismissed !== null && pending.every((item) => dismissed.has(item.path));
  const dismiss = () => { setDismissed(new Set(pending.map((item) => item.path))); setNotice(null); };

  // Opening the sheet: a new capture, or back to full when one is already running.
  const [openRequest, setOpenRequest] = useState(0);
  const openCapture = useCallback((mode: "thought" | "meeting") => {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    setOpenRequest((n) => n + 1);
    if (capture.phase === "idle") void capture.start(mode);
  }, [capture]);

  const onVaultMessage = useCallback((message: VaultMessage) => {
    if (message.type === "capture") openCapture(message.mode ?? "thought");
    else if (message.type === "signOut") { vault.current?.clearSession(); void signOut(); }
    else if (message.type === "signedOut") {
      // Only a server "no" signs the app out; a page that merely loaded before its session gets it back.
      void checkSession().then((state) => {
        if (state === "rejected") void credentialRejected();
        else if (state === "ok") vault.current?.restoreSession();
      });
    }
  }, [openCapture]);

  const closeSheet = useCallback(() => { refresh(); vault.current?.reload(); }, [refresh]);

  return (
    // The site draws its own tabs (B10), including the centre mic, which calls the app's recorder; the app
    // only keeps the vault inside the system bars, so the site's safe-area padding is never doubled.
    <View style={[styles.screen, { paddingTop: insets.top, paddingBottom: insets.bottom }]}>
      {token ? <Vault ref={vault} token={token} onMessage={onVaultMessage} /> : null}

      {flashText ? (
        <Animated.View style={[styles.banner, { top: insets.top + 8, opacity: fade }]} pointerEvents="none">
          <Text style={[styles.bannerText, { color: colors.green, fontWeight: "600" }]}>{flashText}</Text>
        </Animated.View>
      ) : (pending.length || notice) && !(hidden && !notice) ? (
        <View style={[styles.banner, { top: insets.top + 8 }]}>
          <View style={{ flex: 1, gap: 2 }}>
            {pending.length && !hidden ? (
              <Text style={styles.bannerText}>
                {pending.length === 1 ? `1 recording (${minutes(pending[0].seconds)})` : `${pending.length} recordings`} waiting to file
              </Text>
            ) : null}
            {notice ? <Text style={[styles.bannerText, { color: colors.body, fontSize: 13 }]}>{notice}</Text> : null}
          </View>
          {pending.length && !hidden ? (
            <Pressable onPress={() => void fileAll()} disabled={busy} style={styles.smallButton} accessibilityRole="button">
              {busy ? <ActivityIndicator color={colors.violet} /> : <Text style={styles.smallButtonText}>File now</Text>}
            </Pressable>
          ) : null}
          <Pressable onPress={dismiss} hitSlop={12} accessibilityRole="button" accessibilityLabel="Dismiss">
            <Text style={styles.dismiss}>✕</Text>
          </Pressable>
        </View>
      ) : null}

      <CaptureSheet capture={capture} onClose={closeSheet} openRequest={openRequest} />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  banner: {
    position: "absolute", left: 12, right: 12, flexDirection: "row", alignItems: "center", gap: 10,
    backgroundColor: colors.white, borderRadius: 14, paddingVertical: 8, paddingHorizontal: 14,
    borderWidth: 1, borderColor: colors.line, elevation: 4,
  },
  bannerText: { flex: 1, fontSize: 14, color: colors.ink },
  smallButton: { minHeight: 40, minWidth: 84, paddingHorizontal: 12, borderRadius: 10, backgroundColor: "#EFEAFB", alignItems: "center", justifyContent: "center" },
  smallButtonText: { fontSize: 14, fontWeight: "600", color: colors.violetDeep },
  dismiss: { fontSize: 16, color: colors.muted, padding: 6 },
});
