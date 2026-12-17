import { StyleSheet, Text, View } from "react-native";
import { colors } from "./theme";

// Logo E (P9): a ring holding a gold dot; "my·nd" as the name.
export function Mark({ size = 28, ring = colors.violet, dot = "#E0A100" }: { size?: number; ring?: string; dot?: string }) {
  const stroke = size * (16 / 120);
  const diameter = size * (92 / 120) + stroke;
  return (
    <View style={{ width: size, height: size, alignItems: "center", justifyContent: "center" }} accessibilityElementsHidden>
      <View style={{ width: diameter, height: diameter, borderRadius: diameter / 2, borderWidth: stroke, borderColor: ring }} />
      <View style={{
        position: "absolute", width: size * (24 / 120), height: size * (24 / 120), borderRadius: size,
        backgroundColor: dot, left: size * (66 / 120), top: size * (30 / 120),
      }} />
    </View>
  );
}

export function Wordmark() {
  return (
    <View style={styles.row} accessible accessibilityLabel="Mynd">
      <Mark />
      <Text style={styles.word}>my<Text style={{ color: colors.violet }}>·</Text>nd</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 10 },
  word: { fontSize: 28, fontWeight: "700", letterSpacing: -0.8, color: colors.ink },
});
