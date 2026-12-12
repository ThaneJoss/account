import { keyStatus, withPersonalKey } from "./vault.js";

const failures = {
  login_required: [401, "请重新登录。"],
  key_missing: [409, "请在账户中心充值并填写自己的 OpenAI API 密钥。"],
  key_exhausted: [402, "密钥额度已用尽。"],
  key_invalid: [422, "密钥无效。"],
  key_blocked: [403, "密钥无法访问分析服务。"],
  key_busy: [409, "密钥正在使用中。"],
  rate_limited: [429, "请求过于频繁，请稍后再试。"],
  upstream_error: [502, "暂时无法获取分析结果。"],
  timeout: [504, "分析服务响应超时。"],
  invalid_request: [400, "无效的分析请求。"],
};
const headers = { "Cache-Control": "no-store" };

function failure(code) {
  const [status, error] = failures[code];
  return Response.json({ code, error }, { status, headers });
}

// The account comes exclusively from the same LogicMap session which owns the analysis.
async function subject(env, authorization) {
  if (!/^Bearer [\w-]{43}$/.test(authorization)) return null;
  const response = await env.LOGIN.fetch("https://login.thanejoss.com/oauth/userinfo", {
    headers: { authorization }, redirect: "manual", signal: AbortSignal.timeout(5000),
  });
  if (response.status === 401 || response.status === 403) return null;
  if (!response.ok) throw new Error("Login unavailable");
  const user = await response.json();
  if (user?.client_id !== "logicmap" || user.scope !== "profile" ||
      typeof user.sub !== "string" || !/^[\w-]{1,120}$/.test(user.sub)) return null;
  return user.sub;
}

function analysisPayload(data) {
  if (data?.model !== "gpt-6-luna" || !Array.isArray(data.input) || data.input.length !== 2 ||
      !Array.isArray(data.questions) || !data.questions.length || data.questions.length > 144) return null;
  const input = data.input.map(({ role, content }) => ({ role, content }));
  if (input[0].role !== "developer" || input[1].role !== "user" ||
      input.some(item => typeof item.content !== "string" || !item.content)) return null;
  const questions = [];
  for (const q of data.questions) {
    if (q?.type !== "choice" || typeof q.name !== "string" || !/^(role_\d+|pair_\d+_\d+)$/.test(q.name) ||
        typeof q.instructions !== "string" || !Array.isArray(q.choices) ||
        q.choices.length < 2 || q.choices.length > 64) return null;
    const choices = q.choices.map(({ value, description }) => ({ value, description }));
    if (choices.some(c => typeof c.value !== "string" || typeof c.description !== "string")) return null;
    questions.push({ type: "choice", name: q.name, instructions: q.instructions, choices });
  }
  return { model: data.model, input, questions };
}

const depleted = new Set([
  "insufficient_quota", "billing_hard_limit_reached", "insufficient_credits",
  "quota_exceeded", "credits_exhausted", "usage_limit_reached", "insufficient_balance",
]);

function classify(status, error) {
  if (status >= 500) return "upstream_error";
  if (status === 402 || depleted.has(error?.code) || depleted.has(error?.type) ||
      /exceeded your current quota|billing hard limit (?:has been )?reached|insufficient (credits|balance)/i.test(error?.message)) {
    return "key_exhausted";
  }
  if (status === 401 || error?.code === "invalid_api_key") return "key_invalid";
  if (status === 403) return "key_blocked";
  if (status === 429) return "rate_limited";
  return "upstream_error";
}

async function analyze(send, key, payload) {
  const deadline = AbortSignal.timeout(47_000);
  try {
    const response = await send("https://api.openai.com/v1/decisions", {
      method: "POST", redirect: "manual", signal: deadline,
      headers: { "Content-Type": "application/json", Authorization: "Bearer " + key },
      body: JSON.stringify(payload),
    });
    const data = await response.json().catch(() => null);
    if (!response.ok) return { code: classify(response.status, data?.error) };
    if (!Array.isArray(data?.answers) || data.answers.length > payload.questions.length) {
      return { code: "upstream_error" };
    }
    // Never forward raw provider messages, response headers, or arbitrary free text.
    const known = new Map(payload.questions.map(q => [q.name, q.choices]));
    const answers = [];
    for (const { name, type, choice, confidence } of data.answers) {
      if (!known.has(name)) return { code: "upstream_error" };
      if (type === "refusal") return { answers: [{ name, type }] };
      if (type !== "choice" || !known.get(name).some(c => c.value === choice) ||
          typeof confidence !== "number") return { code: "upstream_error" };
      answers.push({ name, type, choice, confidence });
    }
    return { answers };
  } catch {
    return { code: deadline.aborted ? "timeout" : "upstream_error" };
  }
}

export async function decisions(request, env, send = fetch) {
  const statusOnly = request.method === "GET" && request.url === "https://account.thanejoss.com/internal/logicmap/key-status";
  const analyzeBatch = request.method === "POST" && request.url === "https://account.thanejoss.com/internal/logicmap/decisions" &&
    request.headers.get("content-type") === "application/json";
  if (!statusOnly && !analyzeBatch) return failure("invalid_request");
  try {
    const userId = await subject(env, request.headers.get("authorization"));
    if (!userId) return failure("login_required");
    if (statusOnly) {
      // This is a UI hint only. Every paid call still requires this subject's active key.
      const { state } = await keyStatus(env, userId);
      return Response.json({ state }, { headers });
    }
    let payload;
    try {
      const text = await request.text();
      if (text.length > 8 * 1024 * 1024) return failure("invalid_request");
      payload = analysisPayload(JSON.parse(text));
    } catch {
      return failure("invalid_request");
    }
    if (!payload) return failure("invalid_request");
    const result = await withPersonalKey(env, userId, key => analyze(send, key, payload));
    return result.code ? failure(result.code) : Response.json(result, { headers });
  } catch {
    return failure("upstream_error");
  }
}
