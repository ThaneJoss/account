import { test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { decisions } from "../src/decisions.js";
import { keyStatus, reactivateKey, saveKey, removeKey } from "../src/vault.js";
import worker from "../src/index.js";

const endpoint = "https://account.thanejoss.com/internal/logicmap/decisions";
const token = "x".repeat(43);
const key = "sk-test-" + "a".repeat(24);
const alternative = "sk-test-" + "b".repeat(24);
const payload = {
  model: "gpt-6-luna",
  input: [{ role: "developer", content: "Test" }, { role: "user", content: "[]" }],
  questions: [{
    type: "choice", name: "role_0", instructions: "Test",
    choices: [{ value: "anchor", description: "1" }, { value: "dependent", description: "2" }],
  }],
};
const success = { answers: [{ type: "choice", name: "role_0", choice: "anchor", confidence: 1 }] };

function request(data = payload) {
  return new Request(endpoint, {
    method: "POST", headers: { authorization: "Bearer " + token, "content-type": "application/json" },
    body: JSON.stringify(data),
  });
}

function harness(t) {
  const db = new DatabaseSync(":memory:");
  t.after(() => db.close());
  db.exec(readFileSync(new URL("../migrations/0001_openai_keys.sql", import.meta.url), "utf8"));
  const profile = { sub: "alice", client_id: "logicmap", scope: "profile" };
  const env = {
    LOGIN: { fetch: async (url, options) => {
      assert.equal(url, "https://login.thanejoss.com/oauth/userinfo");
      assert.equal(options.redirect, "manual");
      assert.deepEqual(options.headers, { authorization: "Bearer " + token });
      return Response.json(profile);
    } },
    KEY_ENCRYPTION_SECRET: randomBytes(32).toString("hex"),
    VAULT: { prepare: sql => ({ bind: (...params) => ({ first: () => db.prepare(sql).get(...params) }) }) },
  };
  const calls = [];
  const run = async (send = () => Response.json(success), data) => {
    const response = await decisions(request(data), env, (url, options) => {
      calls.push({ url, ...options });
      return send();
    });
    assert.equal(response.headers.get("cache-control"), "no-store");
    const body = await response.text();
    assert.ok(!body.includes(key) && !body.includes(token));
    return { status: response.status, ...JSON.parse(body) };
  };
  return { db, env, profile, calls, run, status: () => keyStatus(env, "alice") };
}

test("public routes and sessions for other clients or subjects cannot use a key", async t => {
  const { env, profile, calls, run } = harness(t);
  await saveKey(env, "alice", key, "");
  assert.equal((await worker.fetch(request(), env)).status, 404);
  profile.client_id = "account";
  assert.equal((await run()).code, "login_required");
  profile.client_id = "logicmap";
  profile.scope = "profile usage:read";
  assert.equal((await run()).code, "login_required");
  profile.scope = "profile";
  profile.sub = "bob";
  assert.equal((await run(undefined, { ...payload, user_id: "alice" })).code, "key_missing");
  profile.sub = "alice";
  assert.equal((await run(undefined, { ...payload, model: "other" })).code, "invalid_request");
  assert.equal((await run(undefined, { ...payload, questions: [] })).code, "invalid_request");
  assert.equal(calls.length, 0);
});

test("only the allowlisted request goes to the fixed endpoint, only choices return", async t => {
  const { env, calls, run } = harness(t);
  await saveKey(env, "alice", key, "");
  const result = await run(() => Response.json({
    ...success, metadata: key, answers: [{ ...success.answers[0], details: key }],
  }), { ...payload, authorization: token, tools: [{}] });
  assert.deepEqual(result, { status: 200, ...success });
  assert.equal(calls.length, 1);
  const [call] = calls;
  assert.equal(call.url, "https://api.openai.com/v1/decisions");
  assert.equal(call.method, "POST");
  assert.equal(call.redirect, "manual");
  assert.deepEqual(call.headers, { Authorization: "Bearer " + key, "Content-Type": "application/json" });
  assert.deepEqual(JSON.parse(call.body), payload);
});

test("quota exhaustion blocks subsequent requests, including duplicate saves, until manual activation", async t => {
  const { env, calls, run, status } = harness(t);
  await saveKey(env, "alice", key, "");
  const original = await status();
  const { promise, resolve } = Promise.withResolvers();
  const started = Promise.withResolvers();
  const first = run(() => { started.resolve(); return promise; });
  await started.promise;
  assert.equal((await run()).code, "key_busy");
  resolve(Response.json({ error: { type: "insufficient_quota", message: key } }, { status: 429 }));
  assert.equal((await first).code, "key_exhausted");
  const paused = await status();
  assert.equal(paused.state, "exhausted");
  assert.notEqual(original.version, paused.version);
  assert.equal((await reactivateKey(env, "alice", original.version)).ok, false);
  assert.equal((await saveKey(env, "alice", key, paused.version)).ok, false);
  for (let n = 0; n < 3; n++) assert.equal((await run()).status, 402);
  assert.equal(calls.length, 1);
  assert.equal((await reactivateKey(env, "alice", paused.version)).ok, true);
  assert.equal((await run()).status, 200);
  assert.equal(calls.length, 2);
});

test("a late error cannot disable a replacement or restore a removed key", async t => {
  const { env, calls, run, status } = harness(t);
  await saveKey(env, "alice", key, "");
  const first = await run(async () => {
    await saveKey(env, "alice", alternative, (await status()).version);
    return Response.json({}, { status: 402 });
  });
  assert.equal(first.code, "upstream_error");
  assert.equal((await status()).state, "active");
  await run(async () => {
    await removeKey(env, "alice", (await status()).version);
    return Response.json({}, { status: 401 });
  });
  assert.equal(calls[1].headers.Authorization, "Bearer " + alternative);
  assert.equal((await run()).code, "key_missing");
  assert.equal(calls.length, 2);
});

for (const [http, error, code, state] of [
  [402, {}, "key_exhausted", "exhausted"],
  [429, { code: "insufficient_quota" }, "key_exhausted", "exhausted"],
  [400, { code: "billing_hard_limit_reached" }, "key_exhausted", "exhausted"],
  [429, { message: "You exceeded your current quota." }, "key_exhausted", "exhausted"],
  [401, {}, "key_invalid", "invalid"],
  [403, {}, "key_blocked", "blocked"],
  [429, { code: "rate_limit_exceeded" }, "rate_limited", "active"],
  [429, {}, "rate_limited", "active"],
  [503, {}, "upstream_error", "active"],
]) {
  test("provider " + http + " " + (error.code || error.message || "") + " -> " + code, async t => {
    const h = harness(t);
    await saveKey(h.env, "alice", key, "");
    const failure = await h.run(() => Response.json({ error: { ...error, detail: key } }, { status: http }));
    assert.equal(failure.code, code);
    assert.equal((await h.status()).state, state);
    assert.equal(h.calls.length, 1);
    const second = await h.run();
    assert.equal(h.calls.length, state === "active" ? 2 : 1);
    assert.equal(second.code, state === "active" ? undefined : code);
  });
}

test("network failure releases the lease and cross-account ciphertext never decrypts", async t => {
  const { db, env, profile, calls, run } = harness(t);
  await saveKey(env, "alice", key, "");
  assert.equal((await run(() => { throw new Error(key); })).code, "upstream_error");
  assert.equal((await run()).status, 200);
  db.exec("UPDATE openai_keys SET user_id='bob'");
  profile.sub = "bob";
  assert.equal((await run()).code, "upstream_error");
  assert.equal(calls.length, 2);
});

test("each user starts without a key and the status check never authorizes a paid call", async t => {
  const { env, profile, calls, run, status } = harness(t);
  const endpoint = "https://account.thanejoss.com/internal/logicmap/key-status";
  const check = () => new Request(endpoint, { headers: { authorization: "Bearer " + token } });
  async function verifyState(state) {
    const response = await decisions(check(), env, () => calls.push("unexpected provider request"));
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("cache-control"), "no-store");
    assert.deepEqual(await response.json(), { state });
  }
  assert.equal((await worker.fetch(check(), env)).status, 404);
  assert.equal((await decisions(new Request(endpoint), env)).status, 401);
  assert.equal((await decisions(new Request(endpoint + "?user_id=alice"), env)).status, 400);
  profile.client_id = "account";
  assert.equal((await decisions(check(), env)).status, 401);
  profile.client_id = "logicmap";
  await verifyState("missing");
  assert.equal((await run()).code, "key_missing");
  await saveKey(env, "alice", key, "");
  await verifyState("active");
  profile.sub = "bob";
  await verifyState("missing");
  assert.equal((await run()).code, "key_missing");
  profile.sub = "alice";
  await removeKey(env, "alice", (await status()).version);
  assert.equal((await run()).code, "key_missing");
  await verifyState("missing");
  assert.equal(calls.length, 0);
});
