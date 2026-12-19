import { useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { signInWithGoogle, signInWithToken } from "./auth";
import { Wordmark } from "./Logo";
import { colors } from "./theme";

export const googleMessages: Record<string, string> = {
  closed: "Mynd isn't open to new accounts yet. Join the waitlist on the website.",
  failed: "Google sign-in didn't finish. Try again.",
  expired: "That sign-in took too long or was already used. Try again.",
  offline: "Could not reach Mynd. Check the connection and try again.",
};

// Sign in with Google. Holding the logo reveals the old vault-token field (Sahil's fallback).
export function Unlock({ onDone, notice }: { onDone: () => void; notice?: string | null }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(notice ?? null);
  const [showToken, setShowToken] = useState(false);
  const [token, setToken] = useState("");

  const google = async () => {
    setBusy(true); setError(null);
    const result = await signInWithGoogle().catch(() => "failed" as const);
    setBusy(false);
    if (result === "ok") onDone();
    else if (result === "cancelled") setError("Sign-in was closed before it finished.");
    else setError(googleMessages[result]);
  };

  const withToken = async () => {
    setBusy(true); setError(null);
    const result = await signInWithToken(token);
    setBusy(false);
    if (result === "ok") onDone();
    else setError(result === "wrong" ? "That token was not accepted." : googleMessages.offline);
  };

  return (
    <View style={styles.screen}>
      <Pressable onLongPress={() => setShowToken((v) => !v)} delayLongPress={1500} accessibilityRole="none">
        <Wordmark />
      </Pressable>
      <Text style={styles.title}>Say it once.</Text>
      <Text style={styles.body}>Hold the mic, talk, and Mynd files it into your notes. Sign in to keep your vault.</Text>

      <Pressable onPress={() => void google()} disabled={busy} style={[styles.button, busy && { opacity: 0.6 }]}
        accessibilityRole="button" accessibilityLabel="Sign in with Google">
        {busy && !showToken ? <ActivityIndicator color={colors.white} /> : (
          <View style={styles.googleRow}>
            <View style={styles.g}><Text style={styles.gText}>G</Text></View>
            <Text style={styles.buttonText}>Sign in with Google</Text>
          </View>
        )}
      </Pressable>
      {error ? <Text style={styles.error}>{error}</Text> : null}

      {showToken ? (
        <View style={styles.tokenBox}>
          <Text style={styles.small}>Vault token</Text>
          <TextInput value={token} onChangeText={setToken} placeholder="Token" placeholderTextColor={colors.faint}
            autoCapitalize="none" autoCorrect={false} secureTextEntry style={styles.input} accessibilityLabel="Vault token" />
          <Pressable onPress={() => void withToken()} disabled={!token.trim() || busy}
            style={[styles.secondary, (!token.trim() || busy) && { opacity: 0.5 }]} accessibilityRole="button">
            <Text style={styles.secondaryText}>Unlock with token</Text>
          </Pressable>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background, padding: 24, paddingTop: 72, gap: 16 },
  title: { fontSize: 30, fontWeight: "600", letterSpacing: -0.5, color: colors.ink, marginTop: 24 },
  body: { fontSize: 15, lineHeight: 22, color: colors.body, marginBottom: 8 },
  button: { minHeight: 52, borderRadius: 12, backgroundColor: colors.ink, alignItems: "center", justifyContent: "center" },
  googleRow: { flexDirection: "row", alignItems: "center", gap: 12 },
  g: { width: 24, height: 24, borderRadius: 12, backgroundColor: colors.white, alignItems: "center", justifyContent: "center" },
  gText: { fontSize: 15, fontWeight: "700", color: colors.violet },
  buttonText: { color: colors.white, fontSize: 16, fontWeight: "600" },
  error: { color: colors.rec, fontSize: 14, lineHeight: 20 },
  tokenBox: { gap: 10, marginTop: 24 },
  small: { fontSize: 12, fontWeight: "600", letterSpacing: 0.6, textTransform: "uppercase", color: colors.muted },
  input: {
    borderWidth: 1, borderColor: colors.line, borderRadius: 12, paddingHorizontal: 14, minHeight: 48,
    fontSize: 15, backgroundColor: colors.white, color: colors.ink,
  },
  secondary: {
    minHeight: 48, borderRadius: 12, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.white,
    alignItems: "center", justifyContent: "center",
  },
  secondaryText: { fontSize: 15, fontWeight: "500", color: colors.ink },
});
