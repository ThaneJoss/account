const logo = `<svg xmlns="http://www.w3.org/2000/svg" width="36" height="40" viewBox="0 0 36 40" aria-hidden="true">
  <path fill="#2563eb" d="M15 1.8a6 6 0 0 1 6 0l11 6.35a6 6 0 0 1 3 5.2v13.3a6 6 0 0 1-3 5.2L21 38.2a6 6 0 0 1-6 0L4 31.85a6 6 0 0 1-3-5.2v-13.3a6 6 0 0 1 3-5.2Z"/>
  <path fill="#fff" d="M8.5 12h19l-2.3 4.3H20v12.4l-4 2.2V16.3H8.5z"/>
</svg>`;
export const favicon = logo;

const icons = {
  logout: '<path d="M10 4H5a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h5m0-8h11m-4-4 4 4-4 4"/>',
  key: '<circle cx="8" cy="15" r="5.5"/><path d="m12 11 9-9m-4 4 3 3M6.5 16.5h.01"/>',
  edit: '<path d="m4 15 12-12a2 2 0 0 1 3 0l2 2a2 2 0 0 1 0 3L9 20l-6 1Zm10-10 5 5"/>',
  secure: '<path d="M12 2 3.5 5v6q0 7 8.5 11 8.5-4 8.5-11V5ZM8 12l3 3 5-6"/>',
  open: '<path d="M7 17 17 7M7 7h10v10"/>',
  arrow: '<path d="M3 12h17m-7-7 7 7-7 7"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  refresh: '<path d="M20 5v5h-5M4 19v-5h5M4 9a8 8 0 0 1 15-1l1 2M4 14l1 2a8 8 0 0 0 15-1"/>',
};

function icon(name) {
  return `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"
    stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icons[name]}</svg>`;
}

function escape(value) {
  return String(value).replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;").replaceAll("'", "&#39;");
}

function layout(title, body, signedIn = false) {
  return `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${escape(title)} · ThaneJoss</title>
  <link rel="icon" href="/favicon.svg" type="image/svg+xml">
  <link rel="stylesheet" href="/styles.css">
</head>
<body>
  <header>
    <div class="width nav">
      <a href="/" class="logo">${logo}ThaneJoss</a>
      ${signedIn
        ? `<form method="post" action="/logout"><button class="exit" title="结束当前统一登录会话">${icon("logout")}退出登录</button></form>`
        : `<a class="exit" href="https://file.thanejoss.com/">文件中转站 ${icon("open")}</a>`}
    </div>
  </header>
  <main class="width ${signedIn ? "overview" : "intro"}">${body}</main>
</body>
</html>`;
}

export function entry(notice = "") {
  return layout("账户中心", `<section class="welcome">
    <div>
      <span class="eyebrow">THANEJOSS ACCOUNT</span>
      <h1>账户中心</h1>
      <p>管理个人资料和通行密钥，查看文件中转站和 LogicMap 的本月用量。</p>
      ${notice ? `<p class="warn" role="status">${escape(notice)}</p>` : ""}
      <a href="/login" class="primary">${icon("key")} 使用通行密钥登录 ${icon("arrow")}</a>
      <small>首次使用？在登录页创建账户即可。</small>
    </div>
    <svg class="illustration" viewBox="0 0 410 330" aria-hidden="true" fill="none">
      <defs>
        <pattern id="grid" width="18" height="18" patternUnits="userSpaceOnUse"><circle cx="9" cy="9" r="1.1" fill="#c1d6fa"/></pattern>
        <linearGradient id="card" x2="1" y2="1"><stop stop-color="#5891ff"/><stop offset=".8" stop-color="#2054de"/></linearGradient>
      </defs>
      <rect width="410" height="330" fill="url(#grid)"/>
      <g stroke-linecap="round" stroke-linejoin="round">
        <g transform="rotate(8 205 165)">
          <rect x="109" y="52" width="238" height="160" rx="20" fill="#d3e4ff" stroke="#a7c5fb"/>
          <rect x="80" y="80" width="238" height="160" rx="20" fill="white" stroke="#a7c5fb"/>
        </g>
        <g transform="rotate(-10 205 165)">
          <rect x="63" y="92" width="238" height="160" rx="20" fill="#abc5ff"/>
          <rect x="63" y="86" width="238" height="160" rx="20" fill="url(#card)"/>
          <circle cx="135" cy="163" r="42" fill="white" fill-opacity=".15"/>
          <circle cx="135" cy="151" r="13" fill="white"/>
          <path d="M111 184q4-15 24-15t24 15q-24 24-48 0" fill="white"/>
          <path d="M199 147h66" stroke="white" stroke-width="9"/>
          <path d="M199 169h46m-46 18h36" stroke="#bcdaff" stroke-width="7"/>
        </g>
        <path d="m291 160 50 18v34q0 42-50 66-50-24-50-66v-34Z" fill="white" stroke="#b9d4fc" stroke-width="2.5"/>
        <path d="m269 214 15 16 30-34" stroke="#2563eb" stroke-width="9"/>
        <path d="M53 67h20M63 57v20m281 51h18m-9-9v18M164 283h12m-6-6v12" stroke="#8db4f8" stroke-width="3"/>
      </g>
    </svg>
  </section>`);
}

export function message(title, explanation, action = "/", label = "返回账户中心") {
  return layout(title, `<section class="message panel">
    <h1>${escape(title)}</h1><p>${escape(explanation)}</p>
    <a href="${escape(action)}" class="primary">${escape(label)} ${icon("arrow")}</a>
  </section>`);
}

function date(value, withTime = false) {
  const parsed = new Date(value);
  if (!value || !Number.isFinite(parsed.valueOf())) return "暂无记录";
  return parsed.toISOString().slice(0, withTime ? 16 : 10).replace("T", " ");
}

function profile(user, error) {
  const initial = Array.from(user.name.trim())[0] || "T";
  return `<section class="panel" aria-label="个人资料">
    <div class="identity"><span class="avatar" aria-hidden="true">${escape(initial)}</span>
      <div><h2 dir="auto">${escape(user.name)}</h2><span class="verified">${icon("secure")}身份已验证</span></div>
    </div>
    <dl>
      <div><dt>账户 ID</dt><dd class="id">${escape(user.sub)}</dd></div>
      <div><dt>注册日期</dt><dd>${date(user.created_at)} UTC</dd></div>
    </dl>
    <details${error ? " open" : ""}>
      <summary>${icon("edit")}修改昵称</summary>
      <form action="/profile" method="post" class="edit">
        <label for="name">新昵称（1 至 80 个字符）</label>
        <div class="field"><input id="name" name="name" value="${escape(user.name)}" autocomplete="nickname" maxlength="160" required dir="auto">
        <button class="primary">保存</button></div>
        ${error ? `<p class="warn" role="alert">${escape(error)}</p>` : ""}
      </form>
    </details>
  </section>`;
}

function keys(passkeys) {
  const rows = Array.isArray(passkeys) ? passkeys.filter(Boolean) : [];
  return `<section class="panel">
    <h2>通行密钥 <span class="count">${rows.length}</span></h2>
    <ul>
      ${rows.map(key => `<li>
        <span class="key">${icon("key")}</span>
        <div><strong dir="auto">${escape(key.name || "通行密钥")}</strong>
          <small>统一登录${key.backed_up ? " · 已备份" : ""}
            ${key.created_at ? " · " + date(key.created_at) : ""}</small>
        </div>
      </li>`).join("")}
    </ul>
    ${rows.length === 0 ? "<p>暂无通行密钥记录。</p>" : ""}
    <a class="add" href="https://login.thanejoss.com/security">${icon("plus")}添加通行密钥</a>
  </section>`;
}

const channels = new Map([
  ["direct", "直连 · Direct"], ["stun", "穿透 · STUN"], ["turn", "中继 · TURN"],
  ["sfu", "转发 · SFU"], ["r2", "云存储 · R2"], ["durable", "取件码请求"],
]);

function amount(value, unit) {
  if (!Number.isFinite(value) || value < 0) return "未设置";
  if (unit === "requests") return value.toLocaleString("zh-CN") + " 次";
  const units = ["B", "KiB", "MiB", "GiB", "TiB", "PiB"];
  let i = 0;
  while (value >= 1024 && i < units.length - 1) { value /= 1024; i++; }
  return value.toLocaleString("zh-CN", { maximumFractionDigits: 2 }) + " " + units[i];
}

function period({ start, end }) {
  return `<p class="period">本月 · ${date(start)} 至 ${date(end, true)} UTC</p>`;
}

function paperUsage(usage) {
  if (!usage) return '<p class="hint">暂时无法获取 LogicMap 用量，请稍后刷新。</p>';
  return `${period(usage.period)}
    <div class="metrics paper">
      <div><span>导入次数</span><strong>${usage.imports.toLocaleString("zh-CN")}</strong></div>
      <div><span>论文篇数</span><strong>${usage.documents.toLocaleString("zh-CN")}</strong></div>
      <div><span>分析批次</span><strong>${usage.analyzedBatches.toLocaleString("zh-CN")}</strong></div>
    </div>`;
}

function fileUsage(usage) {
  if (!usage) return '<p class="hint">暂时无法获取文件用量，请稍后刷新。</p>';
  const lines = usage.summary.filter(row => channels.has(row?.service));
  return `${period(usage.period)}
    <div class="metrics">
      <div><span>文件流量</span><strong>${amount(usage.totals.bytes, "bytes")}</strong></div>
      <div><span>取件码请求</span><strong>${amount(usage.totals.requests, "requests")}</strong></div>
    </div>
    <table aria-label="各服务用量与月额度">
      <thead><tr><th scope="col">服务</th><th scope="col">已用</th><th scope="col">月额度</th></tr></thead>
      <tbody>${lines.map(row => `<tr>
        <th scope="row">${channels.get(row.service)}</th><td>${amount(row.usage, row.unit)}</td>
        <td>${amount(row.quota, row.unit)}</td>
      </tr>`).join("")}</tbody>
    </table>`;
}

export function dashboard(user, { file, paper }, error) {
  return layout("账户总览", `<div class="heading">
    <h1>账户总览</h1><a href="/" class="refresh">${icon("refresh")} 刷新</a>
  </div>
  <div class="grid">
    <div class="column">${profile(user, error)}${keys(user.passkeys)}</div>
    <div class="column services">
      <section class="panel usage">
        <div class="top"><h2>LogicMap 论文工作台</h2>
          <a href="https://paper.thanejoss.com/api/auth/login" aria-label="进入 LogicMap 论文工作台">进入 ${icon("open")}</a>
        </div>
        ${paperUsage(paper)}
      </section>
      <section class="panel usage">
        <div class="top"><h2>文件中转站</h2>
          <a href="https://file.thanejoss.com/api/auth/login" aria-label="进入文件中转站">进入 ${icon("open")}</a>
        </div>
        ${fileUsage(file)}
      </section>
    </div>
  </div>`, true);
}
