// Which Mynd the app talks to. The beta build points at staging until B2 is checked there.
export const API_BASE = "https://mynd-staging.up.railway.app";
export const LIVE_URL = API_BASE.replace(/^http/, "ws") + "/api/transcribe/live";
