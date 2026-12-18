import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, AppState, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { Recorder, type PendingRecording } from "../modules/mynd-recorder";
import { fileRecording, FileError, type Mode } from "./api";
import { signOut } from "./auth";
import { CaptureSheet } from "./CaptureSheet";
import { Wordmark } from "./Logo";
import { colors } from "./theme";
import { useCapture, type PendingMeta } from "./useCapture";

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
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [hint, setHint] = useState(false);

  const refresh = useCallback(() => { setPending(Recorder?.listPending() ?? []); }, []);
  const capture = useCapture(refresh);

  useEffect(() => {
    refresh();
    capture.resumeIfRecording();
    const sub = AppState.addEventListener("change", (state) => { if (state === "active") refresh(); });
    return () => sub.remove();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const filePending = async (item: PendingRecording) => {
    const meta = readMeta(item.meta);
    setBusy(item.path); setNotice(null);
    try {
      const filed = await fileRecording(item.uri, meta.mode as Mode, meta.typed);
      Recorder?.markFiled(item.path);
      setNotice(`Filed: ${filed.words} words.`);
    } catch (e) {
      setNotice(e instanceof FileError ? e.message : `Could not file it (${e instanceof Error ? e.message : String(e)}). It is still saved on this phone.`);
    }
    setBusy(null);
    refresh();
  };

  return (
    <View style={styles.screen}>
      <ScrollView contentContainerStyle={styles.content}>
        <Wordmark />
        <Text style={styles.title}>Say it once.</Text>
        <Text style={styles.body}>Hold the mic to capture a thought or a meeting. It keeps listening with the screen off, and files itself when you're done.</Text>

        {pending.length ? (
          <View style={styles.card}>
            <Text style={styles.label}>Waiting to file</Text>
            {pending.map((item) => {
              const meta = readMeta(item.meta);
              return (
                <View key={item.path} style={styles.pendingRow}>
                  <Text style={styles.pendingText}>
                    {meta.mode === "meeting" ? "Meeting" : "Thought"} · {minutes(item.seconds)}
                    {meta.startedAt ? ` · ${new Date(meta.startedAt).toLocaleString()}` : ""}
                  </Text>
                  <Pressable onPress={() => void filePending(item)} disabled={busy !== null} style={styles.smallButton} accessibilityRole="button">
                    {busy === item.path ? <ActivityIndicator color={colors.violet} /> : <Text style={styles.smallButtonText}>File it</Text>}
                  </Pressable>
                </View>
              );
            })}
            <Text style={styles.small}>Kept safely on this phone until Mynd has it.</Text>
          </View>
        ) : null}
        {notice ? <Text style={styles.notice}>{notice}</Text> : null}
        <Pressable onPress={() => void signOut()} disabled={capture.phase !== "idle"} accessibilityRole="button" style={styles.signOut}>
          <Text style={styles.signOutText}>Sign out</Text>
        </Pressable>
      </ScrollView>

      <View style={styles.bar}>
        {hint ? <Text style={styles.hint}>Hold to start listening</Text> : null}
        <Pressable
          accessibilityRole="button" accessibilityLabel="Hold to talk"
          delayLongPress={250}
          onLongPress={() => { setHint(false); void capture.start("thought"); }}
          onPress={() => { setHint(true); setTimeout(() => setHint(false), 2000); }}
          style={({ pressed }) => [styles.mic, pressed && { transform: [{ scale: 0.94 }] }]}>
          <MicIcon />
        </Pressable>
      </View>

      <CaptureSheet capture={capture} onClose={refresh} />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { padding: 24, paddingTop: 56, gap: 14, paddingBottom: 140 },
  title: { fontSize: 30, fontWeight: "600", letterSpacing: -0.5, color: colors.ink, marginTop: 20 },
  body: { fontSize: 15, lineHeight: 22, color: colors.body },
  card: { backgroundColor: colors.white, borderRadius: 16, padding: 16, gap: 10, marginTop: 8 },
  label: { fontSize: 12, fontWeight: "600", letterSpacing: 0.6, textTransform: "uppercase", color: colors.muted },
  pendingRow: { flexDirection: "row", alignItems: "center", gap: 12 },
  pendingText: { flex: 1, fontSize: 15, color: colors.ink },
  smallButton: { minHeight: 44, minWidth: 72, paddingHorizontal: 14, borderRadius: 10, backgroundColor: "#EFEAFB", alignItems: "center", justifyContent: "center" },
  smallButtonText: { fontSize: 14, fontWeight: "600", color: colors.violetDeep },
  small: { fontSize: 12, color: colors.muted },
  notice: { fontSize: 14, color: colors.body },
  signOut: { alignSelf: "flex-start", minHeight: 44, justifyContent: "center", marginTop: 24 },
  signOutText: { fontSize: 14, color: colors.muted, textDecorationLine: "underline" },
  bar: {
    position: "absolute", left: 0, right: 0, bottom: 0, height: 112, backgroundColor: colors.white,
    borderTopWidth: 1, borderTopColor: colors.line, alignItems: "center", justifyContent: "flex-start",
  },
  hint: { position: "absolute", top: -34, fontSize: 13, fontWeight: "500", color: colors.ink, backgroundColor: colors.white, paddingHorizontal: 10, paddingVertical: 4, borderRadius: 8, overflow: "hidden" },
  mic: {
    width: 64, height: 64, marginTop: -30, borderRadius: 32, borderWidth: 4, borderColor: colors.background,
    backgroundColor: colors.ink, alignItems: "center", justifyContent: "center",
  },
});
