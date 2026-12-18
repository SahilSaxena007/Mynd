import { Platform } from "react-native";
import { requireNativeModule, type NativeModule } from "expo";

// The Android recorder (modules/mynd-recorder/android). A foreground service records 16 kHz mono
// 16-bit WAV to the app's private storage and streams quarter-second chunks for the live preview.

export type RecorderStatus = {
  recording: boolean;
  paused?: boolean;
  mode?: string;
  seconds?: number;
  path?: string | null;
  uri?: string | null;
  event?: string;
};

export type PendingRecording = {
  path: string; uri: string; name: string; bytes: number; seconds: number; meta: string | null;
};

type Events = {
  onAudio(event: { data: string; seconds: number }): void;
  onStatus(event: RecorderStatus): void;
};

declare class MyndRecorderModule extends NativeModule<Events> {
  start(mode: string): Promise<RecorderStatus>;
  pause(): boolean;
  resume(): boolean;
  setMode(mode: string): boolean;
  status(): RecorderStatus;
  stop(): Promise<RecorderStatus>;
  writeMeta(path: string, json: string): boolean;
  listPending(): PendingRecording[];
  markFiled(path: string): boolean;
}

export const Recorder: MyndRecorderModule | null =
  Platform.OS === "android" ? requireNativeModule<MyndRecorderModule>("MyndRecorder") : null;

// Android's Share menu: text (usually a YouTube link) shared into Mynd.
export type SharedText = { text: string; title: string };
declare class MyndShareModule extends NativeModule<{ onShare(event: SharedText): void }> {
  take(): SharedText | null;
}
export const Share: MyndShareModule | null =
  Platform.OS === "android" ? requireNativeModule<MyndShareModule>("MyndShare") : null;
