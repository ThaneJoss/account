import { dashboard, entry, favicon, message, recharge } from "./views.js";
import { styles } from "./styles.js";
import { keyStatus, saveKey, removeKey, reactivateKey } from "./vault.js";

const SITE = "https://account.thanejoss.com";
const LOGIN = "https://login.thanejoss.com";
const CLIENT = "account";
const CALLBACK = SITE + "/oauth/callback";
const FLOW = "__Host-account_flow";
const SESSION = "__Host-account_session";
const tokenFormat = /^[A-Za-z0-9_-]{43}$/;
const security = {
  "cache-control": "private, no-store",
  "content-security-policy": "default-src 'none'; style-src 'self'; img-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'",
  "cross-origin-opener-policy": "same-origin",
  "cross-origin-resource-policy": "same-origin",
  "permissions-policy": "camera=(), microphone=(), geolocation=(), payment=(), usb=()",
  "referrer-policy": "no-referrer",
  "strict-transport-security": "max-age=31536000",
  "x-content-type-options": "nosniff",
  "x-frame-options": "DENY",
  "x-robots-tag": "noindex, nofollow",
};

function reply(body, status = 200, cookies = [], headers = {}) {
  const h = new Headers({ "content-type": "text/html; charset=utf-8", ...security, ...headers });
  for (const cookie of cookies) h.append("set-cookie", cookie);
  return new Response(body, { status, headers: h });
}

function redirect(location, cookies) {
  return reply(null, 303, cookies, { location });
}

function cookie(key, value = "", ttl = 0) {
  return key + "=" + value + "; Max-Age=" + ttl + "; Path=/; Secure; HttpOnly; SameSite=Lax";
}

function readCookie(request, key) {
  const prefix = key + "=";
  const matches = (request.headers.get("cookie") || "").split(";")
    .map(c => c.trim()).filter(c => c.startsWith(prefix));
  return matches.length === 1 ? matches[0].slice(prefix.length) : "";
}

function base64url(bytes) {
  return btoa(String.fromCharCode(...bytes)).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
}

function random() {
  return base64url(crypto.getRandomValues(new Uint8Array(32)));
}

async function startLogin(destination = "/") {
  const state = random();
  const verifier = random();
  const challenge = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier));
  const query = new URLSearchParams({
    response_type: "code", client_id: CLIENT, redirect_uri: CALLBACK, scope: "profile usage:read",
    state, code_challenge: base64url(new Uint8Array(challenge)), code_challenge_method: "S256",
  });
  const marker = destination === "/recharge" ? ".r" : "";
  return redirect(LOGIN + "/oauth/authorize?" + query, [cookie(FLOW, state + "." + verifier + marker, 300)]);
}

// Only send credentials to the bound workers, and never follow redirects with them.
function postForm(env, endpoint, data) {
  return env.LOGIN.fetch(LOGIN + endpoint, {
    method: "POST", redirect: "manual", signal: AbortSignal.timeout(8000),
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(data).toString(),
  });
}

function loginError(status = 400) {
  return reply(message("登录未完成", "本次登录请求无效或已过期，请重新登录。", "/login", "重新登录"),
    status, [cookie(FLOW)]);
}

async function callback(request, env, params) {
  const flow = readCookie(request, FLOW);
  const state = params.get("state");
  const code = params.get("code");
  if (!/^[\w-]{43}\.[\w-]{43}(?:\.r)?$/.test(flow) || params.getAll("state").length !== 1 ||
      params.getAll("code").length !== 1 || !tokenFormat.test(code) || params.has("error") ||
      (params.has("iss") && (params.getAll("iss").length !== 1 || params.get("iss") !== LOGIN))) {
    return loginError();
  }
  const [expectedState, verifier, marker] = flow.split(".");
  if (expectedState !== state) return loginError();
  try {
    const result = await postForm(env, "/oauth/token", {
      grant_type: "authorization_code", code, client_id: CLIENT, redirect_uri: CALLBACK,
      code_verifier: verifier,
    });
    if (!result.ok) return loginError(result.status >= 500 ? 502 : 400);
    const { access_token, token_type, expires_in } = await result.json();
    if (typeof access_token !== "string" || !tokenFormat.test(access_token) ||
        token_type?.toLowerCase() !== "bearer" || !Number.isSafeInteger(expires_in) || expires_in < 1) {
      return loginError(502);
    }
    if (!await getIdentity(env, access_token)) return loginError(401);
    return redirect(marker === "r" ? "/recharge" : "/", [cookie(FLOW), cookie(SESSION, access_token, expires_in)]);
  } catch {
    return reply(message("暂时无法登录", "登录服务连接失败，请稍后重试。", "/login", "重新登录"),
      503, [cookie(FLOW)]);
  }
}

async function getIdentity(env, token) {
  if (!tokenFormat.test(token)) return null;
  const response = await env.LOGIN.fetch(LOGIN + "/oauth/userinfo", {
    headers: { authorization: "Bearer " + token }, redirect: "manual", signal: AbortSignal.timeout(8000),
  });
  if (response.status === 401 || response.status === 403) return null;
  if (!response.ok) throw new Error("User information unavailable");
  const user = await response.json();
  if (!user || user.client_id !== CLIENT || typeof user.sub !== "string" || !user.sub ||
      typeof user.name !== "string" || typeof user.scope !== "string" ||
      !user.scope.split(" ").includes("profile")) return null;
  return user;
}

function fileSummary(usage) {
  if (Array.isArray(usage.summary) && Number.isFinite(usage.totals?.bytes) &&
      Number.isFinite(usage.totals.requests)) return usage;
  return null;
}

function paperSummary({ period, imports, documents, analyzedBatches }) {
  if (![imports, documents, analyzedBatches].every(n => Number.isSafeInteger(n) && n >= 0)) return null;
  return { period, imports, documents, analyzedBatches };
}

async function getUsage(binding, url, token, summarize) {
  try {
    const response = await binding.fetch(url, {
      headers: { authorization: "Bearer " + token }, redirect: "manual", signal: AbortSignal.timeout(4500),
    });
    if (!response.ok) return null;
    const usage = await response.json();
    const { start, end } = usage?.period || {};
    if (typeof start !== "string" || typeof end !== "string" || !(Date.parse(start) <= Date.parse(end))) return null;
    return summarize(usage);
  } catch {
    // A failed binding must not hide the other service or the user's profile.
    return null;
  }
}

async function logout(env, token) {
  if (tokenFormat.test(token)) {
    try {
      const result = await postForm(env, "/oauth/revoke", { token });
      if (!result.ok && result.status !== 401) throw new Error("Revoke failed");
    } catch {
      return reply(message("未能退出登录", "暂时无法结束统一登录会话，请返回账户中心重试。"), 503);
    }
  }
  return redirect("/", [cookie(SESSION), cookie(FLOW)]);
}

async function readForm(request) {
  if (request.headers.get("content-type")?.split(";")[0].trim() !== "application/x-www-form-urlencoded" ||
      Number(request.headers.get("content-length")) > 2048 || !request.body) return null;
  const reader = request.body.getReader();
  let text = "";
  const decoder = new TextDecoder();
  let size = 0;
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > 2048) {
      await reader.cancel();
      return null;
    }
    text += decoder.decode(value, { stream: true });
  }
  const params = new URLSearchParams(text + decoder.decode());
  const fields = [...params.keys()];
  if (new Set(fields).size !== fields.length) return null;
  return params;
}

async function readName(request) {
  const params = await readForm(request);
  if (!params) return "";
  const name = params.get("name")?.trim();
  if (!name || Array.from(name).length > 80 || /[\p{Cc}\u202a-\u202e\u2066-\u2069]/u.test(name)) return "";
  return name;
}

function expired() {
  return reply(entry("登录已过期，请重新登录。"), 200, [cookie(SESSION)]);
}

async function readKeyStatus(env, sub) {
  try {
    const { state, last4, version } = await keyStatus(env, sub);
    if (state === "missing") return { state, last4: "", version: "" };
    if (!["active", "exhausted", "invalid", "blocked"].includes(state) ||
        typeof last4 !== "string" || !/^[A-Za-z0-9_-]{4}$/.test(last4) ||
        typeof version !== "string" || !version) return null;
    return { state, last4, version };
  } catch {
    return null;
  }
}

// Bind each action to this tab's account, session and key revision. A switch of
// account in a different tab or a concurrent update invalidates the old form.
async function formProofs(token, sub, status) {
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey("raw", encoder.encode(token), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const actions = ["save"];
  if (status.state !== "missing") actions.push("remove");
  if (["exhausted", "blocked"].includes(status.state)) actions.push("reactivate");
  const proofs = new Map();
  for (const action of actions) {
    const data = JSON.stringify(["/recharge", sub, status.state, status.version, action]);
    const signature = await crypto.subtle.sign("HMAC", key, encoder.encode(data));
    proofs.set(action, base64url(new Uint8Array(signature)));
  }
  return proofs;
}

function rechargeError(text, status) {
  return reply(message("未能更新密钥", text, "/recharge", "返回充值页"), status);
}

async function manageKey(request, env) {
  const token = readCookie(request, SESSION);
  const user = await getIdentity(env, token);
  if (!user) {
    if (request.method === "GET") return startLogin("/recharge");
    return rechargeError("登录已过期，请重新登录后再操作。", 401);
  }
  const status = await readKeyStatus(env, user.sub);
  const proofs = status ? await formProofs(token, user.sub, status) : null;
  if (request.method === "GET") {
    return reply(recharge(user, status, proofs), status ? 200 : 503, [], { "referrer-policy": "same-origin" });
  }
  if (!status) return rechargeError("密钥服务暂时不可用，请稍后重试。", 503);
  const params = await readForm(request);
  const action = params?.get("action");
  if (!params || !proofs.has(action) || proofs.get(action) !== params.get("proof")) {
    return rechargeError("账户或密钥状态可能已变化，请刷新页面后再操作。", 409);
  }
  if ([...params.keys()].length !== (action === "save" ? 3 : 2)) return rechargeError("请使用页面上的表单提交。", 400);
  try {
    let result;
    if (action === "save") {
      const apiKey = params.get("apiKey")?.trim();
      if (!apiKey || !/^sk-[A-Za-z0-9_-]{16,509}$/.test(apiKey) || apiKey.startsWith("sk-admin-")) {
        return rechargeError("请填写完整的 OpenAI 项目 API 密钥。此处不接受管理员密钥。", 400);
      }
      result = await saveKey(env, user.sub, apiKey, status.version);
    } else if (action === "remove") {
      result = await removeKey(env, user.sub, status.version);
    } else {
      result = await reactivateKey(env, user.sub, status.version);
    }
    if (!result.ok) return rechargeError(action === "save"
      ? "请核对密钥状态。如需替换，请使用一把不同的密钥。"
      : "密钥状态已变化，请刷新页面后再操作。", 409);
    return redirect("/recharge");
  } catch {
    // Never reflect exceptions, submitted fields or the upstream response.
    return rechargeError("密钥服务暂时不可用，请稍后检查状态。", 503);
  }
}

async function overview(request, env, token, edit) {
  if (!token && !edit) return reply(entry());
  const user = await getIdentity(env, token);
  if (!user) return expired();
  let error;
  if (edit) {
    const name = await readName(request);
    if (!name) error = "昵称需要 1 至 80 个字符，不能包含控制字符。";
    else {
      const result = await env.LOGIN.fetch(LOGIN + "/oauth/profile", {
        method: "POST", redirect: "manual", signal: AbortSignal.timeout(8000),
        headers: { authorization: "Bearer " + token, "content-type": "application/json" },
        body: JSON.stringify({ name }),
      });
      if (result.ok) return redirect("/");
      if (result.status === 401 || result.status === 403) return expired();
      if (result.status >= 500) throw new Error("Profile update unavailable");
      const rejected = await result.json().catch(() => null);
      error = typeof rejected?.error === "string" ? rejected.error : "无法更新昵称，请重试。";
    }
  }
  const usageAllowed = user.scope.split(" ").includes("usage:read");
  const [file, paper, api] = await Promise.all([
    usageAllowed ? getUsage(env.FILE, "https://file.thanejoss.com/api/auth/usage", token, fileSummary) : null,
    usageAllowed ? getUsage(env.LOGICMAP, "https://paper.thanejoss.com/api/auth/usage", token, paperSummary) : null,
    readKeyStatus(env, user.sub),
  ]);
  return reply(dashboard(user, { file, paper, api }, error), error ? 400 : 200, [], { "referrer-policy": "same-origin" });
}

async function handle(request, env) {
  const url = new URL(request.url);
  const path = url.pathname;
  if (url.origin !== SITE) return reply(null, 404);
  if (path === "/recharge") {
    if (url.search) return reply(null, 400);
    if (request.method !== "GET" && request.method !== "POST") return reply(null, 405, [], { allow: "GET, POST" });
    if (request.method === "POST" && request.headers.get("origin") !== SITE) return reply(null, 403);
    return manageKey(request, env);
  }
  if (request.method === "GET") {
    if (path === "/health") return reply('{"ok":true}', 200, [], { "content-type": "application/json" });
    if (path === "/styles.css") return reply(styles, 200, [], { "content-type": "text/css; charset=utf-8" });
    if (path === "/favicon.svg") return reply(favicon, 200, [], { "content-type": "image/svg+xml" });
    if (path === "/login") return startLogin();
    if (path === "/oauth/callback") return callback(request, env, url.searchParams);
    if (path === "/") return overview(request, env, readCookie(request, SESSION), false);
  }
  if (path === "/logout" || path === "/profile") {
    if (request.method !== "POST") return reply(null, 405, [], { allow: "POST" });
    if (request.headers.get("origin") !== SITE) return reply(null, 403);
    const token = readCookie(request, SESSION);
    return path === "/logout" ? logout(env, token) : overview(request, env, token, true);
  }
  return reply(message("未找到页面", "此链接已失效或地址有误。"), 404);
}

export default {
  async fetch(request, env) {
    try {
      if (request.method === "HEAD") {
        if (new URL(request.url).pathname === "/oauth/callback") return reply(null, 405, [], { allow: "GET" });
        const response = await handle(new Request(request.url, { headers: request.headers }), env);
        return new Response(null, { status: response.status, headers: response.headers });
      }
      return await handle(request, env);
    } catch {
      return reply(message("暂时无法连接", "账户服务暂时不可用，请稍后重试。"), 503);
    }
  },
};
