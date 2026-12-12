import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import worker from "../src/index.js";

const site = "https://account.thanejoss.com";
const issuer = "https://login.thanejoss.com";
const token = "t".repeat(43);
const code = "a".repeat(43);
const session = "__Host-account_session=" + token;
const user = {
  sub: "my-id", name: '爱丽丝"><script>alert(0)</script>', client_id: "account",
  scope: "profile usage:read", created_at: "2026-09-01T12:00:00Z",
  email: "internal@example.test",
  passkeys: [{ name: "<script>bad()</script>", created_at: "2026-10-16T00:00:00Z", backed_up: true }],
};
const usage = {
  period: { start: "2026-12-01T00:00:00Z", end: "2026-12-15T12:00:00Z" },
  totals: { bytes: 2048, requests: 10 },
  summary: [
    { service: "r2", unit: "bytes", usage: 2048, quota: 1048576 },
    { service: "durable", unit: "requests", usage: 10, quota: 0 },
  ],
};
const paperUrl = "https://paper.thanejoss.com/api/auth/usage";
const fileUrl = "https://file.thanejoss.com/api/auth/usage";
const paper = {
  period: usage.period, imports: 45, documents: 26, analyzedBatches: 1234,
  title: "Sensitive document title", author: "Private author",
};

function harness(overrides = {}, bindings = {}) {
  const calls = [];
  function binding(handlers) {
    return { fetch: async (url, init) => {
      calls.push({ url, ...init });
      const fn = overrides[url] || handlers[url];
      if (!fn) throw new Error("Unexpected endpoint");
      return fn();
    } };
  }
  const env = {
    ...bindings,
    LOGIN: binding({
      [issuer + "/oauth/token"]: () => Response.json({access_token:token,token_type:"Bearer",expires_in:1200}),
      [issuer + "/oauth/userinfo"]: () => Response.json(user),
      [issuer + "/oauth/profile"]: () => Response.json({name:"Bob"}),
      [issuer + "/oauth/revoke"]: () => new Response(null),
    }),
    FILE: binding({[fileUrl]: () => Response.json(usage)}),
    LOGICMAP: binding({[paperUrl]: () => Response.json(paper)}),
  };
  function send(path, cookie = "", init = {}) {
    return worker.fetch(new Request(site + path, { ...init, headers: {cookie, ...init.headers} }), env);
  }
  function post(path, body, origin = site) {
    return send(path, session, {
      method: "POST", headers: { origin, "content-type": "application/x-www-form-urlencoded" }, body,
    });
  }
  return {send,post,calls,env};
}

async function login(send) {
  const result = await send("/login");
  assert.equal(result.status, 303);
  const location = new URL(result.headers.get("location"));
  const q = location.searchParams;
  const cookie = result.headers.get("set-cookie");
  assert.match(cookie, /^__Host-account_flow=[\w-]{43}\.[\w-]{43}; Max-Age=300; Path=\/; Secure; HttpOnly; SameSite=Lax$/);
  assert.equal(location.origin + location.pathname, issuer + "/oauth/authorize");
  assert.equal(q.get("client_id"), "account");
  assert.equal(q.get("response_type"), "code");
  assert.equal(q.get("scope"), "profile usage:read");
  assert.equal(q.get("redirect_uri"), site + "/oauth/callback");
  assert.equal(q.get("code_challenge_method"), "S256");
  const verifier = cookie.split(".")[1].split(";")[0];
  assert.ok(!location.href.includes(verifier));
  assert.equal(q.get("code_challenge"), createHash("sha256").update(verifier).digest("base64url"));
  const state = q.get("state");
  return {cookie:cookie.split(";")[0], state, verifier, path:"/oauth/callback?code=" + code + "&state=" + state};
}

test("guest entry, health, and canonical origin", async () => {
  const {send,calls} = harness();
  const res = await send("/");
  assert.equal(res.status, 200);
  assert.match(await res.text(), /href="\/login"/);
  assert.deepEqual(await (await send("/health")).json(), {ok:true});
  assert.equal((await worker.fetch(new Request("https://other.test/login"), {})).status, 404);
  assert.equal(calls.length, 0);
});

test("login sends an S256 challenge, exchanges only through LOGIN and sets a host-only cookie", async () => {
  const {send,calls} = harness();
  const flow = await login(send);
  assert.notEqual(flow.state, (await login(send)).state);
  const res = await send(flow.path, flow.cookie);
  assert.equal(res.status, 303);
  assert.equal(res.headers.get("location"), "/");
  assert.equal(res.headers.get("referrer-policy"), "no-referrer");
  const [clear, set] = res.headers.getSetCookie();
  assert.match(clear, /^__Host-account_flow=; Max-Age=0/);
  assert.equal(set, session + "; Max-Age=1200; Path=/; Secure; HttpOnly; SameSite=Lax");
  assert.deepEqual(calls.map(c => c.url), [issuer + "/oauth/token", issuer + "/oauth/userinfo"]);
  assert.equal(calls[0].method, "POST");
  assert.equal(calls[0].redirect, "manual");
  assert.deepEqual(Object.fromEntries(new URLSearchParams(calls[0].body)), {
    grant_type:"authorization_code", code, client_id:"account", redirect_uri:site + "/oauth/callback",
    code_verifier:flow.verifier,
  });
});

test("callback rejects missing flow, mismatched state, duplicate parameters and foreign issuer", async () => {
  const {send,calls} = harness();
  const flow = await login(send);
  for (const suffix of ["x", "&error=blocked", "&state=" + flow.state, "&code=abc", "&iss=https://other.test"]) {
    const res = await send(flow.path + suffix, flow.cookie);
    assert.equal(res.status, 400);
    assert.match(res.headers.get("set-cookie"), /Max-Age=0/);
    assert.ok(!(await res.text()).includes(code));
  }
  assert.equal((await send(flow.path)).status, 400);
  assert.equal((await send(flow.path, flow.cookie, { method:"HEAD" })).status, 405);
  assert.equal(calls.length, 0);
});

test("foreign token cannot create a session or access user data", async () => {
  const {send,calls} = harness({[issuer + "/oauth/userinfo"]: () => Response.json({...user,client_id:"file-transfer"})});
  const flow = await login(send);
  const res = await send(flow.path, flow.cookie);
  assert.equal(res.status, 401);
  assert.ok(!res.headers.get("set-cookie").includes(session));
  const home = await send("/", session);
  assert.match(home.headers.get("set-cookie"), /Max-Age=0/);
  assert.match(await home.text(), /登录已过期/);
  assert.ok(!calls.some(c => c.url.includes("api/auth/usage")));
});

test("profile and usage are private and escaped, and no email or token enters the document", async () => {
  const {send,calls} = harness();
  const res = await send("/", session);
  const html = await res.text();
  assert.equal(res.status, 200);
  assert.match(res.headers.get("cache-control"), /no-store/);
  assert.match(res.headers.get("content-security-policy"), /frame-ancestors 'none'/);
  assert.match(html, /my-id/);
  assert.match(html, /已备份/);
  assert.ok(html.includes(issuer + "/security"));
  assert.match(html, /&lt;script&gt;/);
  assert.doesNotMatch(html, /<script>|internal@example/);
  assert.ok(!html.includes(token));
  assert.match(html, /2 KiB/);
  assert.match(html, /1 MiB/);
  assert.match(html, /0 次/);
  assert.match(html, /LogicMap 论文工作台/);
  assert.ok(html.includes('href="https://file.thanejoss.com/api/auth/login"'));
  assert.ok(html.includes('href="https://paper.thanejoss.com/api/auth/login"'));
  assert.match(html, /导入次数<\/span><strong>45</);
  assert.match(html, /论文篇数<\/span><strong>26</);
  assert.match(html, /分析批次<\/span><strong>1,234</);
  assert.doesNotMatch(html, /Sensitive document title|Private author/);
  assert.deepEqual(calls.map(c => c.url), [issuer + "/oauth/userinfo", fileUrl, paperUrl]);
  for (const call of calls) {
    assert.equal(call.headers.authorization, "Bearer " + token);
    assert.equal(call.redirect, "manual");
  }
});

test("both usage requests start before either responds", async () => {
  const pendingFile = Promise.withResolvers();
  const pendingPaper = Promise.withResolvers();
  const {send, calls} = harness({
    [fileUrl]: () => pendingFile.promise,
    [paperUrl]: () => pendingPaper.promise,
  });
  const home = send("/", session);
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(calls.map(c => c.url), [issuer + "/oauth/userinfo", fileUrl, paperUrl]);
  pendingFile.resolve(Response.json(usage));
  pendingPaper.resolve(Response.json(paper));
  assert.equal((await home).status, 200);
});

test("a LogicMap error or malformed counts leave file usage and the workbench link available", async () => {
  for (const fail of [
    () => new Response(null, {status:503}),
    () => { throw new Error("unavailable"); },
    () => Response.json({...paper, imports: -1}),
    () => Response.json({...paper, documents: "private"}),
    () => Response.json({...paper, period: {}}),
  ]) {
    const {send} = harness({[paperUrl]:fail});
    const html = await (await send("/", session)).text();
    assert.match(html, /2 KiB/);
    assert.match(html, /暂时无法获取 LogicMap 用量/);
    assert.ok(html.includes('href="https://paper.thanejoss.com/api/auth/login"'));
    assert.doesNotMatch(html, /分析批次/);
  }
});

test("file service failure leaves LogicMap visible, missing scope skips both services", async () => {
  for (const scope of ["profile", "profile usage:read"]) {
    const {send,calls} = harness({
      [issuer + "/oauth/userinfo"]: () => Response.json({...user,scope}),
      [fileUrl]: () => new Response(null, {status:503}),
    });
    const res = await send("/", session);
    const html = await res.text();
    assert.match(html, /my-id/);
    assert.match(html, /暂时无法获取文件用量/);
    assert.equal(html.includes("分析批次"), scope !== "profile");
    assert.equal(calls.length, scope === "profile" ? 1 : 3);
  }
});

test("logout and profile changes require same-origin POST", async () => {
  const {send,post,calls} = harness();
  for (const path of ["/logout", "/profile"]) {
    assert.equal((await send(path, session)).status, 405);
    assert.equal((await post(path,"name=Bob", "https://file.thanejoss.com")).status, 403);
    assert.equal((await post(path,"name=Bob", "")).status, 403);
  }
  assert.equal(calls.length, 0);
});

test("nickname edits validate Unicode, reject oversized, duplicate and empty input, and submit JSON", async () => {
  const {post,calls} = harness();
  for (const value of ["name=", "name=Bob&name=A", "name=%00", "name=" + "中".repeat(81), "name=" + "a".repeat(2100)]) {
    assert.equal((await post("/profile",value)).status, 400);
  }
  const name = "🌌".repeat(80);
  assert.equal((await post("/profile", new URLSearchParams({name:" " + name + " "}).toString())).status, 303);
  const edits = calls.filter(c => c.url === issuer + "/oauth/profile");
  assert.equal(edits.length, 1);
  assert.deepEqual(JSON.parse(edits[0].body), {name});
  assert.equal(edits[0].headers.authorization, "Bearer " + token);
});

test("logout revokes the SSO session, clears local cookies, and reports a revoke failure", async () => {
  const {post,calls} = harness();
  const done = await post("/logout", "");
  assert.equal(done.status, 303);
  assert.equal(done.headers.get("location"), "/");
  assert.match(done.headers.get("set-cookie"), /__Host-account_session=; Max-Age=0/);
  assert.equal(calls[0].url, issuer + "/oauth/revoke");
  assert.equal(calls[0].body, "token=" + token);
  const offline = harness({[issuer + "/oauth/revoke"]: () => new Response(null, {status:503})});
  const failed = await offline.post("/logout","");
  assert.equal(failed.status, 503);
  assert.match(await failed.text(), /未能退出登录/);
});

const rechargePath = "/recharge";
const mockKey = "sk-proj-" + "test".repeat(12) + "XY90";
const nextKey = "sk-" + "mock".repeat(12) + "ZZ99";

function keyHarness(t, overrides) {
  const db = new DatabaseSync(":memory:");
  t.after(() => db.close());
  db.exec(readFileSync(new URL("../migrations/0001_openai_keys.sql", import.meta.url), "utf8"));
  const bindings = {
    KEY_ENCRYPTION_SECRET: randomBytes(32).toString("hex"),
    VAULT: { prepare: sql => ({ bind: (...params) => ({ first: () => db.prepare(sql).get(...params) }) }) },
  };
  const { send, post, calls, env } = harness(overrides, bindings);
  return {
    bindings: env, send, post, calls,
    read: async () => (await send(rechargePath, session)).text(),
    row: () => db.prepare("SELECT * FROM openai_keys").get(),
    change: state => db.prepare("UPDATE openai_keys SET state = ?").run(state),
  };
}

function fields(html, action, apiKey) {
  const pattern = new RegExp('name="action" value="' + action + '">\\s*<input type="hidden" name="proof" value="([\\w-]{43})">');
  const proof = html.match(pattern)?.[1];
  assert.ok(proof, "Expected form action " + action);
  const data = new URLSearchParams({ action, proof });
  if (apiKey !== undefined) data.set("apiKey", apiKey);
  return data.toString();
}

test("recharge login returns only to the fixed path, never a caller-supplied URL", async () => {
  const {send} = harness();
  const start = await send(rechargePath);
  assert.equal(start.status, 303);
  const query = new URL(start.headers.get("location")).searchParams;
  const cookie = start.headers.get("set-cookie").split(";")[0];
  const state = query.get("state");
  const callback = "/oauth/callback?code=" + code + "&state=" + state + "&returnTo=https://other.test/";
  const result = await send(callback, cookie);
  assert.equal(result.headers.get("location"), rechargePath);
  assert.equal((await send(callback, cookie + ".other")).status, 400);
  assert.equal((await send("/recharge?returnTo=https://other.test/")).status, 400);
  const flow = await login(send);
  assert.equal((await send(flow.path + "&returnTo=https://other.test/", flow.cookie)).headers.get("location"), "/");
});

test("recharge forms encrypt, replace and remove a single key, and show only the suffix", async t => {
  const {row, read, send, post, calls} = keyHarness(t);
  const initial = await read();
  assert.match(initial, /data-state="missing"/);
  assert.match(initial, /保存密钥不会购买额度/);
  assert.match(initial, /请先填写你自己的 OpenAI 项目密钥/);
  assert.match(initial, /平台不提供共享密钥/);
  assert.match(initial, /type="password" name="apiKey"/);
  assert.doesNotMatch(initial, /<script|value="remove"|value="reactivate"/);
  const submitted = fields(initial, "save", " " + mockKey + " ");
  const response = await post(rechargePath, submitted);
  assert.equal(response.status, 303);
  assert.equal(response.headers.get("location"), rechargePath);
  assert.equal(response.headers.get("set-cookie"), null);
  const first = row();
  assert.equal(first.user_id, user.sub);
  assert.equal(first.state, "active");
  assert.equal(first.last4, "XY90");
  assert.ok(!JSON.stringify(first).includes(mockKey));
  const saved = await read();
  const overview = await (await send("/", session)).text();
  assert.ok(overview.includes('href="/recharge"'));
  for (const html of [saved, overview]) {
    assert.match(html, /data-state="active"/);
    assert.match(html, /•••• XY90/);
    for (const secret of [mockKey, token, first.ciphertext, first.iv, first.version]) assert.ok(!html.includes(secret));
  }
  assert.equal((await post(rechargePath, submitted)).status, 409);
  assert.equal((await post(rechargePath, fields(saved, "save", nextKey))).status, 303);
  assert.equal(row().last4, "ZZ99");
  assert.equal((await post(rechargePath, fields(saved, "remove"))).status, 409);
  assert.equal((await post(rechargePath, fields(await read(), "remove"))).status, 303);
  assert.equal(row(), undefined);
  assert.equal((await post(rechargePath, fields(saved, "save", mockKey))).status, 409);
  assert.equal(row(), undefined);
  assert.ok(!JSON.stringify(calls).includes(mockKey));
});

test("quota and access failures stay paused unless explicitly reactivated, invalid keys require replacement", async t => {
  const {row, read, post, change} = keyHarness(t);
  await post(rechargePath, fields(await read(), "save", mockKey));
  for (const state of ["exhausted", "blocked", "invalid"]) {
    change(state);
    const page = await read();
    assert.ok(page.includes('data-state="' + state + '"'));
    const result = await post(rechargePath, fields(page, "save", mockKey));
    assert.equal(result.status, 409);
    assert.ok(!(await result.text()).includes(mockKey));
    assert.equal(row().state, state);
    if (state === "invalid") {
      assert.doesNotMatch(page, /value="reactivate"/);
      assert.equal((await post(rechargePath, fields(page, "remove").replace("remove", "reactivate"))).status, 409);
      assert.equal(row().state, state);
    } else {
      const form = fields(page, "reactivate");
      assert.equal((await post(rechargePath, form)).status, 303);
      assert.equal(row().state, "active");
      assert.equal((await post(rechargePath, form)).status, 409);
    }
  }
});

test("recharge requires a same-origin form and proof bound to account, session, version and action", async t => {
  let sub = user.sub;
  const {row, read, send, post} = keyHarness(t, {
    [issuer + "/oauth/userinfo"]: () => Response.json({...user, sub}),
  });
  const form = fields(await read(), "save", mockKey);
  assert.equal((await post(rechargePath, form, "https://paper.thanejoss.com")).status, 403);
  assert.equal((await post(rechargePath, form, "")).status, 403);
  const init = { method:"POST", headers:{origin:site, "content-type":"application/x-www-form-urlencoded"}, body:form };
  assert.equal((await send(rechargePath, "", init)).status, 401);
  assert.equal((await send(rechargePath, session.replace(token, code), init)).status, 409);
  assert.equal((await post(rechargePath, form + "&action=save")).status, 409);
  assert.equal((await post(rechargePath, form.replace("action=save","action=remove"))).status, 409);
  assert.equal((await post(rechargePath + "?action=save", form)).status, 400);
  assert.equal((await post(rechargePath, form + "x".repeat(2100))).status, 409);
  sub = "another-user";
  assert.equal((await post(rechargePath, form)).status, 409);
  assert.equal(row(), undefined);
});

test("bad key formats, missing database and encryption failures never echo submitted data", async t => {
  const {bindings, read, send, post, row} = keyHarness(t);
  const page = await read();
  for (const bad of ["sk-short", "sk-admin-" + "z".repeat(20), mockKey + "@", "sk-" + "z".repeat(510)]) {
    const response = await post(rechargePath, fields(page, "save", bad));
    assert.equal(response.status, 400);
    assert.ok(!(await response.text()).includes(bad));
  }
  bindings.KEY_ENCRYPTION_SECRET = "";
  const failure = await post(rechargePath, fields(page, "save", mockKey));
  assert.equal(failure.status, 503);
  assert.ok(!(await failure.text()).includes(mockKey));
  assert.equal(row(), undefined);
  delete bindings.VAULT;
  const overview = await send("/", session);
  assert.equal(overview.status, 200);
  assert.match(await overview.text(), /data-state="offline"[\s\S]*分析批次/);
  const offline = await send(rechargePath, session);
  assert.equal(offline.status, 503);
  assert.doesNotMatch(await offline.text(), /name="apiKey"/);
});
