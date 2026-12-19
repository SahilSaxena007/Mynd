import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { appIntentUrl, appRedirect, appReturnPage, challengeFor, openAppCode, sealAppCode, validChallenge } from "../lib/app-sign-in";

// Offline: the Android sign-in code is useless without the verifier, expires, and resists tampering.
process.env.GOOGLE_CLIENT_SECRET = "check-secret";
const verifier = randomBytes(32).toString("base64url");
const challenge = challengeFor(verifier);
assert.ok(validChallenge(challenge));
assert.ok(!validChallenge("short") && !validChallenge(null) && !validChallenge(`${challenge}=`));

const code = sealAppCode("session-token-abc", challenge, 1_000);
assert.equal(openAppCode(code, verifier, 2_000), "session-token-abc", "right verifier opens it");
assert.equal(openAppCode(code, randomBytes(32).toString("base64url"), 2_000), null, "another verifier cannot");
assert.equal(openAppCode(code, verifier, 1_000 + 5 * 60 * 1000 + 1), null, "expires after five minutes");
const bytes = Buffer.from(code, "base64url"); bytes[bytes.length - 1] ^= 1;
assert.equal(openAppCode(bytes.toString("base64url"), verifier, 2_000), null, "tampered code refused");
assert.equal(openAppCode("not-a-code", verifier, 2_000), null);
assert.ok(!code.includes("session-token-abc") && !Buffer.from(code, "base64url").toString("latin1").includes("session-token"), "token not readable in the link");
process.env.GOOGLE_CLIENT_SECRET = "rotated";
assert.equal(openAppCode(code, verifier, 2_000), null, "a different server secret cannot open it");
assert.equal(appRedirect({ code: "x" }), "mynd://signed-in?code=x");
assert.equal(appIntentUrl({ code: "a-b_c" }), "intent://signed-in?code=a-b_c#Intent;scheme=mynd;package=app.mynd.android;end");
assert.ok(appReturnPage({ code: "x" }).includes('href="intent://signed-in?code=x#Intent;scheme=mynd;package=app.mynd.android;end"'));
assert.ok(!appReturnPage({ error: "<b>" }).includes("<b>"), "the page escapes what it shows");
assert.equal(appIntentUrl({ result: "connected" }, "calendar"), "intent://calendar?result=connected#Intent;scheme=mynd;package=app.mynd.android;end");
console.log("PASS app-sign-in: verifier-bound, expiring, tamper-proof codes; token never readable in the redirect.");
