import { StatusBar } from "expo-status-bar";
import { useEffect, useState } from "react";
import { View } from "react-native";
import { loadCredential, onSignedOut } from "./src/auth";
import { Home } from "./src/Home";
import { colors } from "./src/theme";
import { Unlock } from "./src/Unlock";

export default function App() {
  const [state, setState] = useState<"loading" | "locked" | "ready">("loading");
  useEffect(() => {
    void loadCredential().then((c) => setState(c ? "ready" : "locked"), () => setState("locked"));
    return onSignedOut(() => setState("locked"));
  }, []);
  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <StatusBar style="dark" />
      {state === "ready" ? <Home /> : state === "locked" ? <Unlock onDone={() => setState("ready")} /> : null}
    </View>
  );
}
