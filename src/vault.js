const encoder = new TextEncoder();
const encode = data => btoa(String.fromCharCode(...new Uint8Array(data)));
const decode = data => Uint8Array.from(atob(data), ch => ch.charCodeAt(0));
const changed = () => ({ ok: false, error: "密钥状态已变更，请刷新后重试。" });

async function encryptionKey(env) {
  const value = env.KEY_ENCRYPTION_SECRET;
  if (typeof value !== "string" || !/^[0-9a-f]{64}$/i.test(value)) throw new Error("Key storage unavailable");
  const bytes = Uint8Array.from(value.match(/../g), hex => Number.parseInt(hex, 16));
  return crypto.subtle.importKey("raw", bytes, "AES-GCM", false, ["encrypt", "decrypt"]);
}

// Authenticate the owning subject so ciphertext copied between accounts fails closed.
function parameters(userId, iv) {
  return { name: "AES-GCM", iv, additionalData: encoder.encode("openai/v1/" + userId) };
}

async function decrypt(env, userId, row) {
  const bytes = await crypto.subtle.decrypt(parameters(userId, decode(row.iv)),
    await encryptionKey(env), decode(row.ciphertext));
  return new TextDecoder().decode(bytes);
}

export async function keyStatus(env, userId) {
  const row = await env.VAULT.prepare("SELECT state, last4, version FROM openai_keys WHERE user_id = ?")
    .bind(userId).first();
  return row || { state: "missing", last4: "", version: "" };
}

export async function saveKey(env, userId, key, expectedVersion) {
  const value = typeof key === "string" ? key.trim() : "";
  if (!/^sk-[A-Za-z0-9_-]{16,509}$/.test(value) || value.startsWith("sk-admin-")) {
    return { ok: false, error: "请输入完整的 OpenAI API 密钥，以 sk- 开头，请勿使用管理员密钥。" };
  }

  const current = await env.VAULT.prepare("SELECT iv, ciphertext, version FROM openai_keys WHERE user_id = ?")
    .bind(userId).first();
  if ((current?.version ?? "") !== expectedVersion) return changed();
  if (current && await decrypt(env, userId, current) === value) {
    return { ok: false, error: "这把密钥已保存，状态未变。请使用其他密钥，或在补充额度后手动重新启用。" };
  }

  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encrypted = await crypto.subtle.encrypt(parameters(userId, iv), await encryptionKey(env), encoder.encode(value));
  const fields = [crypto.randomUUID(), encode(iv), encode(encrypted), value.slice(-4), userId];
  // Use separate insert and update paths so a stale form cannot recreate a deleted key.
  const saved = current
    ? await env.VAULT.prepare(`UPDATE openai_keys SET version=?, iv=?, ciphertext=?, last4=?,
        state='active', lease_id=NULL, lease_until=0, updated_at=unixepoch()
        WHERE user_id=? AND version=? RETURNING version`).bind(...fields, expectedVersion).first()
    : await env.VAULT.prepare(`INSERT INTO openai_keys (version,iv,ciphertext,last4,user_id,state)
        VALUES (?,?,?,?,?,'active') ON CONFLICT(user_id) DO NOTHING RETURNING version`).bind(...fields).first();
  return saved ? { ok: true } : changed();
}

export async function removeKey(env, userId, expectedVersion) {
  const removed = await env.VAULT.prepare("DELETE FROM openai_keys WHERE user_id=? AND version=? RETURNING version")
    .bind(userId, expectedVersion).first();
  return removed ? { ok: true } : changed();
}

export async function reactivateKey(env, userId, expectedVersion) {
  const active = await env.VAULT.prepare(`UPDATE openai_keys SET state='active', version=?, updated_at=unixepoch()
    WHERE user_id=? AND version=? AND state IN ('exhausted','blocked') RETURNING version`)
    .bind(crypto.randomUUID(), userId, expectedVersion).first();
  return active ? { ok: true } : changed();
}

// Reserve before calling the provider. A second tab cannot spend from a key
// while the first request is waiting for a quota decision. A crash expires the lease.
export async function withPersonalKey(env, userId, send) {
  const lease = crypto.randomUUID();
  const row = await env.VAULT.prepare(`UPDATE openai_keys SET lease_id=?, lease_until=unixepoch()+90
    WHERE user_id=? AND state='active' AND lease_until<=unixepoch() RETURNING version, iv, ciphertext`)
    .bind(lease, userId).first();
  if (!row) {
    const { state } = await keyStatus(env, userId);
    return { code: state === "active" ? "key_busy" : "key_" + state };
  }

  let result;
  try {
    result = await send(await decrypt(env, userId, row));
  } finally {
    // Replacing or removing the key while OpenAI responds must not change its successor.
    const state = { key_exhausted: "exhausted", key_invalid: "invalid", key_blocked: "blocked" }[result?.code];
    const finished = await env.VAULT.prepare(`UPDATE openai_keys SET state=?, version=?,
        lease_id=NULL, lease_until=0, updated_at=CASE WHEN ?='active' THEN updated_at ELSE unixepoch() END
        WHERE user_id=? AND version=? AND lease_id=? RETURNING version`)
      .bind(state ?? "active", state ? crypto.randomUUID() : row.version,
        state ?? "active", userId, row.version, lease).first();
    if (!finished) result = { code: "upstream_error" };
  }
  return result;
}
