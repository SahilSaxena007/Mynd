import { useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { signInWithToken } from "./auth";
import { Wordmark } from "./Logo";
import { colors } from "./theme";

// First run: paste the vault token once. B1's Google sign-in replaces this screen.
export function Unlock({ onDone }: { onDone: () => void }) {
  const [token, setToken] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    setBusy(true); setError(null);
    const result = await signInWithToken(token);
    setBusy(false);
    if (result === "ok") onDone();
    else setError(result === "wrong" ? "That token was not accepted." : "Could not reach Mynd. Check the connection and try again.");
  };

  return (
    <View style={styles.screen}>
      <Wordmark />
      <Text style={styles.title}>Unlock your vault</Text>
      <Text style={styles.body}>Paste your Mynd token once. It stays in this phone's secure storage.</Text>
      <TextInput value={token} onChangeText={setToken} placeholder="Token" placeholderTextColor={colors.faint}
        autoCapitalize="none" autoCorrect={false} secureTextEntry style={styles.input} accessibilityLabel="Token" />
      {error ? <Text style={styles.error}>{error}</Text> : null}
      <Pressable onPress={() => void submit()} disabled={!token.trim() || busy} style={[styles.button, (!token.trim() || busy) && { opacity: 0.5 }]}>
        {busy ? <ActivityIndicator color={colors.white} /> : <Text style={styles.buttonText}>Unlock</Text>}
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background, padding: 24, paddingTop: 72, gap: 16 },
  title: { fontSize: 26, fontWeight: "600", color: colors.ink, marginTop: 24 },
  body: { fontSize: 15, lineHeight: 22, color: colors.body },
  input: {
    borderWidth: 1, borderColor: colors.line, borderRadius: 12, paddingHorizontal: 14, minHeight: 48,
    fontSize: 15, backgroundColor: colors.white, color: colors.ink,
  },
  error: { color: colors.rec, fontSize: 14 },
  button: { minHeight: 48, borderRadius: 12, backgroundColor: colors.ink, alignItems: "center", justifyContent: "center" },
  buttonText: { color: colors.white, fontSize: 15, fontWeight: "600" },
});
