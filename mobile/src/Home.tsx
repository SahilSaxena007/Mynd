import { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, AppState, Pressable, StyleSheet, Text, View } from "react-native";
import { Recorder, type PendingRecording } from "../modules/mynd-recorder";
import { fileRecording, FileError, type Mode } from "./api";
import { checkSession, credentialRejected, loadCredential, signOut } from "./auth";
import { CaptureSheet } from "./CaptureSheet";
import { colors } from "./theme";
import { useCapture, type PendingMeta } from "./useCapture";
import { Vault, type VaultHandle, type VaultMessage } from "./Vault";

function MicIcon() {
  // A microphone drawn with views (no SVG dependency): capsule, cradle, stem.
  return (
    <View style={{ alignItems: "center" }} accessibilityElementsHidden>
      <View style={{ width: 10, height: 15, borderRadius: 5, borderWidth: 2, borderColor: colors.white }} />
      <View style={{ width: 16, height: 8, marginTop: -4, borderBottomLeftRadius: 8, borderBottomRightRadius: 8, borderWidth: 2, borderTopWidth: 0, borderColor: colors.white }} />
      <View style={{ width: 2, height: 4, backgroundColor: colors.white }} />
    </View>
  );
}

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
  const [hint, setHint] = useState(false);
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

  // Recordings that did not reach Mynd yet (offline, or the app closed): sent oldest first.
  const fileAll = async () => {
    setBusy(true); setNotice(null);
    let filed = 0;
    for (const item of pending) {
      const meta = readMeta(item.meta);
      try {
        await fileRecording(item.uri, meta.mode as Mode, meta.typed);
        Recorder?.markFiled(item.path);
        filed++;
      } catch (e) {
        setNotice(e instanceof FileError ? e.message : `Could not file it (${e instanceof Error ? e.message : String(e)}). It is still saved on this phone.`);
        break;
      }
    }
    if (filed) { setNotice(`Filed ${filed} recording${filed > 1 ? "s" : ""}.`); vault.current?.reload(); }
    setBusy(false);
    refresh();
  };

  const onVaultMessage = useCallback((message: VaultMessage) => {
    if (message.type === "capture") void capture.start(message.mode ?? "thought");
    else if (message.type === "signOut") { vault.current?.clearSession(); void signOut(); }
    else if (message.type === "signedOut") {
      // Only a server "no" signs the app out; a page that merely loaded before its session gets it back.
      void checkSession().then((state) => {
        if (state === "rejected") void credentialRejected();
        else if (state === "ok") vault.current?.restoreSession();
      });
    }
  }, [capture]);

  const closeSheet = useCallback(() => { refresh(); vault.current?.reload(); }, [refresh]);

  return (
    <View style={styles.screen}>
      {token ? <Vault ref={vault} token={token} onMessage={onVaultMessage} /> : null}

      {pending.length || notice ? (
        <View style={styles.banner}>
          {pending.length ? (
            <>
              <Text style={styles.bannerText}>
                {pending.length === 1 ? `1 recording (${minutes(pending[0].seconds)})` : `${pending.length} recordings`} waiting to file
              </Text>
              <Pressable onPress={() => void fileAll()} disabled={busy} style={styles.smallButton} accessibilityRole="button">
                {busy ? <ActivityIndicator color={colors.violet} /> : <Text style={styles.smallButtonText}>File now</Text>}
              </Pressable>
            </>
          ) : <Text style={styles.bannerText}>{notice}</Text>}
          {notice ? <Pressable onPress={() => setNotice(null)} accessibilityRole="button" accessibilityLabel="Dismiss">
            <Text style={styles.dismiss}>✕</Text></Pressable> : null}
        </View>
      ) : null}

      {hint ? <Text style={styles.hint}>Hold to start listening</Text> : null}
      <Pressable
        accessibilityRole="button" accessibilityLabel="Hold to talk"
        delayLongPress={250}
        onLongPress={() => { setHint(false); void capture.start("thought"); }}
        onPress={() => { setHint(true); setTimeout(() => setHint(false), 2000); }}
        style={({ pressed }) => [styles.mic, pressed && { transform: [{ scale: 0.94 }] }]}>
        <MicIcon />
      </Pressable>

      <CaptureSheet capture={capture} onClose={closeSheet} />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background, paddingTop: 28 },
  banner: {
    position: "absolute", top: 36, left: 12, right: 12, flexDirection: "row", alignItems: "center", gap: 10,
    backgroundColor: colors.white, borderRadius: 14, paddingVertical: 8, paddingHorizontal: 14,
    borderWidth: 1, borderColor: colors.line, elevation: 4,
  },
  bannerText: { flex: 1, fontSize: 14, color: colors.ink },
  smallButton: { minHeight: 40, minWidth: 84, paddingHorizontal: 12, borderRadius: 10, backgroundColor: "#EFEAFB", alignItems: "center", justifyContent: "center" },
  smallButtonText: { fontSize: 14, fontWeight: "600", color: colors.violetDeep },
  dismiss: { fontSize: 16, color: colors.muted, padding: 6 },
  hint: { position: "absolute", right: 16, bottom: 158, fontSize: 13, fontWeight: "500", color: colors.ink, backgroundColor: colors.white, paddingHorizontal: 10, paddingVertical: 4, borderRadius: 8, overflow: "hidden", elevation: 3 },
  // Above the site's bottom navigation.
  mic: {
    position: "absolute", right: 16, bottom: 84, width: 64, height: 64, borderRadius: 32, borderWidth: 4,
    borderColor: colors.background, backgroundColor: colors.ink, alignItems: "center", justifyContent: "center", elevation: 6,
  },
});
