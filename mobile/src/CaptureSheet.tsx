import { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator, Animated, BackHandler, Keyboard, PanResponder, Pressable, ScrollView, StyleSheet, Text, TextInput, View,
  type LayoutChangeEvent, type ScrollViewInstance,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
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

// The visible bar when minimised, and the room left for the site's bottom tabs beneath it.
const BAR = 76;
const TABS = 76;

// The capture sheet (design: Phone page, screen 2), as a bottom sheet with two resting places: full,
// and minimised to a bar above the site's tabs. Dragging only moves it: it never files and never
// discards, and the recording and transcript carry on either way. Only "Done, file it" files.
export function CaptureSheet({ capture, onClose, openRequest }: { capture: Capture; onClose: () => void; openRequest: number }) {
  const [draft, setDraft] = useState("");
  const [height, setHeight] = useState(0);
  const [minimised, setMinimised] = useState(false);
  const insets = useSafeAreaInsets();
  const scroll = useRef<ScrollViewInstance>(null);
  const { phase, mode, seconds, lines, interim, live, result, error } = capture;
  const active = phase === "recording" || phase === "paused" || phase === "starting";
  const visible = phase !== "idle";

  // 0 = full; low = minimised. Starts off-screen and springs in.
  const y = useRef(new Animated.Value(2000)).current;
  const low = Math.max(0, height - BAR - TABS);
  const lowRef = useRef(low);
  lowRef.current = low;
  const at = useRef(0);
  useEffect(() => { const id = y.addListener(({ value }) => { at.current = value; }); return () => y.removeListener(id); }, [y]);

  const snap = useCallback((to: "full" | "min", velocity = 0) => {
    const target = to === "full" ? 0 : lowRef.current;
    setMinimised(to === "min");
    if (to === "min") Keyboard.dismiss();
    Animated.spring(y, { toValue: target, velocity, damping: 22, stiffness: 240, mass: 0.9, useNativeDriver: true }).start();
  }, [y]);

  // A new capture (or the mic tapped while minimised) opens the sheet full, at once.
  const measured = height > 0;
  useEffect(() => {
    if (!visible || !measured) return;
    snap("full");
  }, [openRequest, visible, measured, snap]);
  // The keyboard or a rotation changed the room: stay where it was, at the new position.
  const minimisedRef = useRef(minimised);
  minimisedRef.current = minimised;
  useEffect(() => {
    if (!visible || !measured) return;
    Animated.spring(y, { toValue: minimisedRef.current ? low : 0, damping: 22, stiffness: 240, useNativeDriver: true }).start();
  }, [low, visible, measured, y]);
  useEffect(() => { if (!visible) { y.setValue(2000); setMinimised(false); } }, [visible, y]);

  // Android back minimises a full sheet; a minimised one leaves back to the page.
  useEffect(() => {
    if (!visible || minimised) return;
    const sub = BackHandler.addEventListener("hardwareBackPress", () => { snap("min"); return true; });
    return () => sub.remove();
  }, [visible, minimised, snap]);

  useEffect(() => { scroll.current?.scrollToEnd({ animated: true }); }, [lines.length, interim?.text]);

  const start = useRef(0);
  // A drag that ends on the bar must not also count as a tap on it.
  const draggedAt = useRef(0);
  const pan = useRef(PanResponder.create({
    onStartShouldSetPanResponder: () => false,
    // Capture phase: a drag on the bar wins over the bar's own tap.
    onMoveShouldSetPanResponderCapture: (_e, g) => Math.abs(g.dy) > 6 && Math.abs(g.dy) > Math.abs(g.dx),
    onPanResponderGrant: () => { y.stopAnimation(); start.current = at.current; draggedAt.current = Date.now(); },
    onPanResponderMove: (_e, g) => {
      const raw = start.current + g.dy;
      const max = lowRef.current;
      // Rubber-band past either resting place.
      const value = raw < 0 ? raw / 4 : raw > max ? max + (raw - max) / 4 : raw;
      y.setValue(value);
    },
    onPanResponderRelease: (_e, g) => {
      draggedAt.current = Date.now();
      const max = lowRef.current;
      const projected = at.current + g.vy * 180;
      const to = g.vy > 0.6 ? "min" : g.vy < -0.6 ? "full" : projected > max / 2 ? "min" : "full";
      snap(to, g.vy);
    },
    onPanResponderTerminate: () => snap(at.current > lowRef.current / 2 ? "min" : "full"),
  })).current;

  const onLayout = (e: LayoutChangeEvent) => {
    const h = e.nativeEvent.layout.height;
    if (Math.abs(h - height) > 1) setHeight(h);
  };

  const fileIt = () => { const text = draft; setDraft(""); snap("full"); void capture.done(text); };
  const close = () => { capture.reset(); onClose(); };

  const status = phase === "paused" ? `Paused · ${clock(seconds)}`
    : phase === "starting" ? "Starting…"
    : phase === "filing" ? "Filing…"
    : phase === "filed" ? "Filed"
    : phase === "failed" ? "Not filed yet"
    : `Listening · ${clock(seconds)}`;

  const preview = live === "reconnecting" ? "Live preview reconnecting. The recording is safe."
    : live === "limit" ? "Live preview off for today. The recording continues."
    : null;

  const lastWords = interim?.text || [...lines].reverse().find((l) => l.kind !== "typed")?.text || "";
  const bodyOpacity = low ? y.interpolate({ inputRange: [0, low * 0.7, low], outputRange: [1, 0.4, 0], extrapolate: "clamp" }) : 1;

  let lastSpeaker: number | null = null;

  if (!visible) return null;
  return (
    <View style={[StyleSheet.absoluteFill, { top: insets.top + 12 }]} pointerEvents="box-none">
      <Animated.View style={[styles.sheetWrap, { transform: [{ translateY: y }] }]} onLayout={onLayout} pointerEvents="box-none">
        <Animated.View style={[styles.body, { opacity: bodyOpacity }]} pointerEvents={minimised ? "none" : "auto"} />
        <View {...pan.panHandlers}>
          <Pressable onPress={() => { if (Date.now() - draggedAt.current > 350) snap(minimised ? "full" : "min"); }} accessibilityRole="button"
            accessibilityLabel={minimised ? "Open the capture sheet" : "Minimise the capture sheet"} style={styles.bar}>
            <View style={styles.handle} />
            <View style={styles.statusRow}>
              <View style={[styles.dot, { backgroundColor: phase === "recording" ? colors.rec : phase === "filed" ? colors.green : colors.faint }]} />
              <Text style={styles.status}>{status}</Text>
              {minimised ? <Text style={styles.barWords} numberOfLines={1}>{lastWords}</Text>
                : active ? <Text style={styles.pocket}>Phone can go in your pocket</Text> : null}
            </View>
          </Pressable>
        </View>

        <Animated.View style={[styles.content, { opacity: bodyOpacity }]} pointerEvents={minimised ? "none" : "auto"}>
          <View style={styles.segment} accessibilityRole="tablist">
            {(["thought", "meeting"] as const).map((m) => (
              <Pressable key={m} accessibilityRole="tab" accessibilityState={{ selected: mode === m }}
                disabled={!active} onPress={() => capture.setMode(m)}
                style={[styles.segmentItem, mode === m && styles.segmentOn]}>
                <Text style={[styles.segmentText, mode === m && styles.segmentTextOn]}>{m === "thought" ? "Thought" : "Meeting"}</Text>
              </Pressable>
            ))}
          </View>

          <ScrollView ref={scroll} style={{ flex: 1 }} contentContainerStyle={styles.transcript} keyboardShouldPersistTaps="handled">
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
                accessibilityLabel="Type while it listens" submitBehavior="submit"
                onSubmitEditing={() => { capture.addTyped(draft); setDraft(""); }} />
            </View>
          ) : null}

          <View style={[styles.actions, { paddingBottom: 12 + insets.bottom }]}>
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
                <Pressable onPress={close} style={styles.secondary} accessibilityRole="button">
                  <Text style={styles.secondaryText}>Close</Text>
                </Pressable>
                <Pressable onPress={() => void capture.retry()} style={styles.primary} accessibilityRole="button">
                  <Text style={styles.primaryText}>Try again</Text>
                </Pressable>
              </>
            ) : (
              <Pressable onPress={close} style={styles.primary} accessibilityRole="button">
                <Text style={styles.primaryText}>Close</Text>
              </Pressable>
            )}
          </View>
        </Animated.View>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  sheetWrap: { flex: 1 },
  // The white of the open sheet sits behind the bar and fades out as it minimises, so only the bar
  // remains above the site's tabs.
  body: { ...StyleSheet.absoluteFill, top: 24, backgroundColor: colors.white },
  bar: {
    minHeight: BAR, backgroundColor: colors.white, borderRadius: 24, paddingTop: 10, paddingHorizontal: 20,
    paddingBottom: 14, gap: 12, elevation: 12, shadowColor: colors.ink, shadowOpacity: 0.18, shadowRadius: 16,
  },
  barWords: { flex: 1, fontSize: 14, color: colors.muted, textAlign: "right" },
  content: { flex: 1, paddingHorizontal: 20, paddingTop: 8, gap: 16 },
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
