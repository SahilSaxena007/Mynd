import { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator, Alert, KeyboardAvoidingView, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View,
  type ScrollViewInstance,
} from "react-native";
import { colors } from "./theme";
import type { useCapture } from "./useCapture";

type Capture = ReturnType<typeof useCapture>;

function clock(seconds: number): string {
  const s = Math.floor(seconds);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = String(s % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${r}` : `${m}:${r}`;
}

// The capture sheet (design: Phone page, screen 2).
export function CaptureSheet({ capture, onClose }: { capture: Capture; onClose: () => void }) {
  const [draft, setDraft] = useState("");
  const scroll = useRef<ScrollViewInstance>(null);
  const { phase, mode, seconds, lines, interim, live, result, error } = capture;
  const active = phase === "recording" || phase === "paused" || phase === "starting";
  const visible = phase !== "idle";

  useEffect(() => { scroll.current?.scrollToEnd({ animated: true }); }, [lines.length, interim?.text]);

  const fileIt = () => { const text = draft; setDraft(""); void capture.done(text); };
  const close = () => {
    if (active) {
      Alert.alert("Still listening", "Mynd is still recording.", [
        { text: "Keep listening", style: "cancel" },
        { text: "Done, file it", onPress: fileIt },
      ]);
      return;
    }
    if (phase === "filing") return;
    capture.reset();
    onClose();
  };

  const status = phase === "paused" ? `Paused · ${clock(seconds)}`
    : phase === "starting" ? "Starting…"
    : phase === "filing" ? "Filing…"
    : phase === "filed" ? "Filed"
    : phase === "failed" ? "Not filed yet"
    : `Listening · ${clock(seconds)}`;

  const preview = live === "reconnecting" ? "Live preview reconnecting. The recording is safe."
    : live === "limit" ? "Live preview off for today. The recording continues."
    : null;

  let lastSpeaker: number | null = null;

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={close} statusBarTranslucent>
      <View style={styles.backdrop}>
        <View style={{ height: 64 }} />
        <KeyboardAvoidingView behavior="height" style={styles.sheet}>
          <View style={styles.handle} />

          <View style={styles.segment} accessibilityRole="tablist">
            {(["thought", "meeting"] as const).map((m) => (
              <Pressable key={m} accessibilityRole="tab" accessibilityState={{ selected: mode === m }}
                disabled={!active} onPress={() => capture.setMode(m)}
                style={[styles.segmentItem, mode === m && styles.segmentOn]}>
                <Text style={[styles.segmentText, mode === m && styles.segmentTextOn]}>{m === "thought" ? "Thought" : "Meeting"}</Text>
              </Pressable>
            ))}
          </View>

          <View style={styles.statusRow}>
            <View style={[styles.dot, { backgroundColor: phase === "recording" ? colors.rec : phase === "filed" ? colors.green : colors.faint }]} />
            <Text style={styles.status}>{status}</Text>
            {active ? <Text style={styles.pocket}>Phone can go in your pocket</Text> : null}
          </View>

          <ScrollView ref={scroll} style={{ flex: 1 }} contentContainerStyle={styles.transcript}>
            {lines.length === 0 && !interim && active ? (
              <Text style={styles.placeholder}>Start talking. Words appear here as you speak.</Text>
            ) : null}
            {lines.map((line, i) => {
              if (line.kind === "typed") {
                return <Text key={i} style={styles.typed}>Typed: {line.text}</Text>;
              }
              const showSpeaker = mode === "meeting" && line.speaker !== null && line.speaker !== lastSpeaker;
              lastSpeaker = line.speaker;
              return (
                <Text key={i} style={styles.line}>
                  {showSpeaker ? <Text style={styles.speaker}>Speaker {(line.speaker ?? 0) + 1}  </Text> : null}
                  {line.text}
                </Text>
              );
            })}
            {interim ? <Text style={[styles.line, styles.interim]}>{interim.text}<Text style={styles.caret}> |</Text></Text> : null}
            {preview && active ? <Text style={styles.note}>{preview}</Text> : null}
            {phase === "filed" && result ? (
              <View style={styles.filed}>
                <Text style={styles.filedTitle}>Filed.</Text>
                <Text style={styles.filedText}>
                  {result.words} words{result.speakers > 1 ? `, ${result.speakers} speakers` : ""}. Mynd will sort it into your notes.
                </Text>
              </View>
            ) : null}
            {error ? <Text style={styles.error}>{error}</Text> : null}
          </ScrollView>

          {active ? (
            <View style={styles.inputBox}>
              <TextInput value={draft} onChangeText={setDraft} placeholder="Type while it listens…"
                placeholderTextColor={colors.faint} style={styles.input} returnKeyType="done"
                accessibilityLabel="Type while it listens" blurOnSubmit={false}
                onSubmitEditing={() => { capture.addTyped(draft); setDraft(""); }} />
            </View>
          ) : null}

          <View style={styles.actions}>
            {active ? (
              <>
                <Pressable onPress={phase === "paused" ? capture.resume : capture.pause} disabled={phase === "starting"}
                  style={styles.secondary} accessibilityRole="button">
                  <Text style={styles.secondaryText}>{phase === "paused" ? "Resume" : "Pause"}</Text>
                </Pressable>
                <Pressable onPress={fileIt} disabled={phase === "starting"} style={styles.primary} accessibilityRole="button">
                  <Text style={styles.primaryText}>Done, file it</Text>
                </Pressable>
              </>
            ) : phase === "filing" ? (
              <View style={[styles.primary, { flexDirection: "row", gap: 10 }]}>
                <ActivityIndicator color={colors.white} />
                <Text style={styles.primaryText}>Filing…</Text>
              </View>
            ) : phase === "failed" ? (
              <>
                <Pressable onPress={() => { capture.reset(); onClose(); }} style={styles.secondary} accessibilityRole="button">
                  <Text style={styles.secondaryText}>Close</Text>
                </Pressable>
                <Pressable onPress={() => void capture.retry()} style={styles.primary} accessibilityRole="button">
                  <Text style={styles.primaryText}>Try again</Text>
                </Pressable>
              </>
            ) : (
              <Pressable onPress={() => { capture.reset(); onClose(); }} style={styles.primary} accessibilityRole="button">
                <Text style={styles.primaryText}>Close</Text>
              </Pressable>
            )}
          </View>
        </KeyboardAvoidingView>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: colors.ink },
  sheet: {
    flex: 1, backgroundColor: colors.white, borderTopLeftRadius: 24, borderTopRightRadius: 24,
    paddingTop: 12, paddingHorizontal: 20, paddingBottom: 24, gap: 16,
  },
  handle: { width: 40, height: 5, borderRadius: 3, backgroundColor: colors.handle, alignSelf: "center" },
  segment: { flexDirection: "row", gap: 4, backgroundColor: colors.segment, borderRadius: 12, padding: 4 },
  segmentItem: { flex: 1, alignItems: "center", paddingVertical: 10, borderRadius: 9, minHeight: 44, justifyContent: "center" },
  segmentOn: { backgroundColor: colors.white },
  segmentText: { fontSize: 14, fontWeight: "500", color: colors.body },
  segmentTextOn: { fontWeight: "600", color: colors.ink },
  statusRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  dot: { width: 10, height: 10, borderRadius: 5 },
  status: { fontSize: 14, fontWeight: "600", color: colors.ink },
  pocket: { marginLeft: "auto", fontSize: 13, color: colors.muted },
  transcript: { gap: 14, paddingBottom: 8 },
  placeholder: { fontSize: 16, color: colors.faint },
  line: { fontSize: 18, lineHeight: 27, color: colors.ink },
  speaker: { fontSize: 13, fontWeight: "600", color: colors.violet },
  interim: { color: colors.faint },
  caret: { color: colors.violet, fontWeight: "700" },
  typed: {
    paddingVertical: 10, paddingHorizontal: 12, borderRadius: 10, backgroundColor: colors.typedBg,
    fontSize: 16, color: colors.typedInk, overflow: "hidden",
  },
  note: { fontSize: 13, color: colors.muted },
  filed: { padding: 14, borderRadius: 12, backgroundColor: "#E7F3EC", gap: 4 },
  filedTitle: { fontSize: 16, fontWeight: "600", color: colors.green },
  filedText: { fontSize: 15, color: colors.ink },
  error: { fontSize: 15, color: colors.rec },
  inputBox: {
    flexDirection: "row", alignItems: "center", borderWidth: 1, borderColor: colors.line,
    borderRadius: 12, paddingHorizontal: 12, minHeight: 48,
  },
  input: { flex: 1, fontSize: 15, color: colors.ink },
  actions: { flexDirection: "row", alignItems: "center", gap: 12 },
  secondary: {
    minHeight: 48, paddingHorizontal: 18, borderRadius: 12, borderWidth: 1, borderColor: colors.line,
    backgroundColor: colors.white, alignItems: "center", justifyContent: "center",
  },
  secondaryText: { fontSize: 15, fontWeight: "500", color: colors.ink },
  primary: {
    flex: 1, minHeight: 48, borderRadius: 12, backgroundColor: colors.ink, alignItems: "center", justifyContent: "center",
  },
  primaryText: { fontSize: 15, fontWeight: "600", color: colors.white },
});
