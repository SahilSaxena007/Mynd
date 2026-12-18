import { useEffect, useState } from "react";
import { ActivityIndicator, Image, Modal, Pressable, StyleSheet, Text, View } from "react-native";
import type { SharedText } from "../modules/mynd-recorder";
import { FileError, shareLink, type SavedLink } from "./api";
import { colors } from "./theme";

// What Android's Share menu opens (B8): saves the link at once and shows what was saved.
export function ShareCard({ shared, onClose }: { shared: SharedText; onClose: () => void }) {
  const [saved, setSaved] = useState<SavedLink | null>(null);
  const [error, setError] = useState<FileError | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let live = true;
    setError(null);
    shareLink(shared.text, shared.title).then(
      (result) => { if (live) setSaved(result); },
      (e) => { if (live) setError(e instanceof FileError ? e : new FileError(String(e), true)); });
    return () => { live = false; };
  }, [shared, attempt]);

  return (
    <Modal transparent animationType="fade" visible onRequestClose={onClose}>
      <Pressable style={styles.scrim} onPress={saved || error ? onClose : undefined}>
        <Pressable style={styles.card}>
          {error ? (
            <>
              <Text style={styles.title}>Not saved</Text>
              <Text style={styles.body}>{error.message}</Text>
              <View style={styles.row}>
                {error.retryable ? <Button label="Try again" onPress={() => setAttempt((n) => n + 1)} primary /> : null}
                <Button label="Close" onPress={onClose} />
              </View>
            </>
          ) : !saved ? (
            <View style={styles.saving}><ActivityIndicator color={colors.violet} /><Text style={styles.body}>Saving…</Text></View>
          ) : (
            <>
              <Text style={styles.kicker}>{saved.repeated ? "Already in Mynd" : "Saved to Mynd"}</Text>
              <Image source={{ uri: saved.thumbnail }} style={styles.thumb} accessibilityIgnoresInvertColors />
              <Text style={styles.title} numberOfLines={3}>{saved.title ?? "YouTube video"}</Text>
              {saved.channel ? <Text style={styles.muted}>{saved.channel}</Text> : null}
              <Text style={styles.body}>It will be filed with your other thoughts.</Text>
              <View style={styles.row}><Button label="Done" onPress={onClose} primary /></View>
            </>
          )}
        </Pressable>
      </Pressable>
    </Modal>
  );
}

function Button({ label, onPress, primary }: { label: string; onPress: () => void; primary?: boolean }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button"
      style={[styles.button, primary ? { backgroundColor: colors.ink } : { borderWidth: 1, borderColor: colors.line }]}>
      <Text style={[styles.buttonText, { color: primary ? colors.white : colors.ink }]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  scrim: { flex: 1, backgroundColor: "rgba(23,22,28,0.45)", justifyContent: "flex-end" },
  card: { backgroundColor: colors.white, borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: 24, gap: 10 },
  saving: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 60 },
  kicker: { fontSize: 12, fontWeight: "600", letterSpacing: 0.6, textTransform: "uppercase", color: colors.green },
  thumb: { width: "100%", aspectRatio: 16 / 9, borderRadius: 12, backgroundColor: colors.segment },
  title: { fontSize: 18, fontWeight: "600", color: colors.ink, lineHeight: 24 },
  muted: { fontSize: 14, color: colors.muted },
  body: { fontSize: 15, lineHeight: 22, color: colors.body },
  row: { flexDirection: "row", gap: 10, marginTop: 8 },
  button: { flex: 1, minHeight: 48, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  buttonText: { fontSize: 15, fontWeight: "600" },
});
