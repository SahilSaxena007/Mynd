# Mynd for Android (B2)

Expo SDK 58 / React Native app. Capture first: hold the mic, a sheet opens (Thought / Meeting,
live transcript, type while it listens, Pause, "Done, file it"). Recording keeps going with the
screen off: `modules/mynd-recorder` is a local Expo module whose Android foreground service
(type microphone, persistent notification, partial wake lock) writes 16 kHz mono WAV to the app's
private storage.

What happens to a capture:
1. The service records to `files/recordings/<time>.wav`, flushed every second; a sidecar
   `.wav.json` holds the mode and typed notes.
2. While it records, quarter-second chunks go to the web app's relay
   (`/api/transcribe/live`) for the live preview. The preview can drop; nothing depends on it.
3. "Done, file it" uploads the whole WAV to `POST /api/capture/audio`; the server transcribes it
   (speakers for meetings) and files one capture. On 201 the file moves to `recordings/filed/`.
   On failure it stays and shows under "Waiting to file" on the home screen.

Auth lives only in `src/auth.ts` (today the vault token; B1's Google sign-in replaces it).
The server it talks to is set in `src/config.ts` (staging).

Expo changes between SDKs: check APIs against the installed packages in `node_modules`, not memory.
Use `npx expo install <package>` to add dependencies. Typecheck: `npx tsc --noEmit`.

Builds run on EAS (`eas build -p android --profile preview` makes an installable APK). There is no
emulator in Claude's sessions; the phone test is on Sahil's OnePlus.
