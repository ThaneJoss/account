export const styles = `
:root {
  color-scheme: light;
  --ink: #182230;
  --muted: #526075;
  --line: #e2e8f0;
  --blue: #1d55d4;
  --wash: #eef4ff;
  --gap: clamp(16px, 2vw, 24px);
  background: #f6f8fc;
  color: var(--ink);
  font: 15px/1.6 Inter, system-ui, "PingFang SC", "Microsoft YaHei", sans-serif;
}
* { box-sizing: border-box; }
body,h1,h2,p,dl,dd,ul { margin: 0; }
a,button,summary { color: var(--blue); text-decoration: none; cursor: pointer; display: inline-flex; align-items: center; justify-content: center; gap: 7px; font-weight: 550; }
button,input { font: inherit; color: inherit; }
button { background: none; border: 0; padding: 0; }
svg { flex: none; }
:focus-visible { outline: 3px solid #2563eb; outline-offset: 4px; }
a:hover,button:hover,summary:hover { color: #103692; }
a:not(.primary,.logo,.add):hover,summary:hover { text-decoration: underline; text-underline-offset: 4px; }
h1,h2 { line-height: 1.35; text-wrap: balance; }
h1 { font-size: 30px; font-weight: 700; letter-spacing: -.02em; }
h2 { font-size: 19px; font-weight: 650; }
p,small { color: var(--muted); }
small { display: block; font-size: 13px; }
.width { width: min(1120px, calc(100% - 48px)); margin-inline: auto; }
header { background: white; border-bottom: 1px solid var(--line); }
.nav,.heading,.top,.identity,.field,li { display: flex; align-items: center; gap: 12px; }
.nav,.heading,.top { justify-content: space-between; }
.nav { min-height: 76px; }
.logo { gap: 10px; font-size: 20px; font-weight: 700; letter-spacing: -.65px; color: var(--ink); }
.exit,.refresh { font-size: 14px; color: var(--muted); font-weight: 500; min-height: 44px; }
.primary { min-height: 48px; padding: 10px 20px; background: #2563eb; color: white; border-radius: 11px; font-weight: 600; gap: 10px; }
.primary:hover { background: var(--blue); color: white; }
.intro { display: grid; place-items: center; min-height: calc(90svh - 77px); padding-block: 48px; }
.welcome { width: min(100%, 930px); display: grid; align-items: center; gap: 24px; grid-template-columns: 1.1fr 1fr; }
.eyebrow { color: var(--blue); letter-spacing: .14em; font-size: 13px; font-weight: 700; }
.welcome h1 { font-size: clamp(40px, 4vw, 54px); margin: 10px 0 16px; }
.welcome p { font-size: 17px; max-width: 19em; line-height: 1.85; }
.welcome .primary { margin: 32px 0 16px; min-height: 52px; padding-inline: 24px; font-size: 16px; }
.welcome .primary svg:last-child { margin-left: 12px; }
.illustration { width: 100%; }
.panel { border-radius: 18px; background: white; padding: clamp(20px, 2.6vw, 30px); border: 1px solid var(--line); box-shadow: 0 3px 10px #16325c04; }
.message { text-align: center; padding: 42px; }
.message p { margin: 14px 0 28px; }
.overview { padding-block: clamp(24px, 4vw, 44px) 56px; }
.heading { margin-bottom: 22px; }
.grid,.column { display: grid; align-items: start; gap: var(--gap); grid-template-columns: minmax(0, 1fr); }
.grid { grid-template-columns: minmax(330px, 1fr) minmax(0, 1.58fr); }
.identity { gap: 16px; overflow-wrap: anywhere; }
.avatar { background: var(--wash); display: grid; place-items: center; width: 60px; height: 60px; font-size: 26px; border-radius: 50%; color: var(--blue); flex: none; font-weight: 650; text-transform: uppercase; }
.identity h2 { font-size: 22px; }
.verified { display: flex; align-items: center; gap: 5px; margin-top: 3px; color: #087443; font-size: 13px; }
.verified svg { width: 16px; }
dl { margin-top: 21px; display: grid; gap: 14px; }
dt { font-size: 13px; color: var(--muted); margin-bottom: 2px; }
dd { font-variant-numeric: tabular-nums; }
.id { font: 14px/1.55 ui-monospace, monospace; overflow-wrap: anywhere; user-select: all; }
details { margin: 19px 0 -8px; padding-top: 10px; border-top: 1px solid var(--line); }
summary { min-height: 40px; list-style: none; font-size: 14px; }
summary::-webkit-details-marker { display: none; }
.edit { margin: 8px 0 12px; }
label { display: block; font-size: 13px; color: var(--muted); margin-bottom: 6px; }
input { min-width: 0; flex: 1; padding: 8px 12px; border-radius: 9px; border: 1px solid #94a3b8; font-size: 16px; }
.field .primary { min-height: 44px; padding: 6px 16px; }
.warn { color: #a2271d; margin-top: 12px; }
.count { border-radius: 20px; background: var(--wash); padding: 2px 9px; font-size: 13px; color: var(--blue); vertical-align: 2px; }
ul { padding: 0; list-style: none; margin-top: 6px; }
li { overflow-wrap: anywhere; padding-block: 14px; }
li + li { border-top: 1px solid var(--line); }
.key { display: grid; place-items: center; width: 36px; height: 36px; flex: none; color: var(--blue); background: var(--wash); border-radius: 10px; }
li strong { font-weight: 600; }
.hint { font-size: 14px; padding: 12px 14px; border-radius: 10px; background: #f6f8fc; }
.add { border: 1px solid #bcd1f6; font-size: 14px; border-radius: 11px; min-height: 44px; width: 100%; margin-top: 8px; }
.add:hover { background: var(--wash); }
.balance,.balance > div,.key-status { display: flex; align-items: center; gap: 12px; }
.balance { justify-content: space-between; margin-bottom: var(--gap); padding-block: 18px; }
.balance > div,.key-status { flex-wrap: wrap; }
.balance h2 { font-size: 17px; }
.balance small { border-left: 1px solid var(--line); padding-left: 14px; }
.balance a { flex: none; min-height: 44px; }
.key-status { gap: 8px; }
.api-state { color: var(--muted); background: #f1f4f9; font-size: 13px; font-weight: 600; border-radius: 8px; padding: 4px 9px; }
.api-state[data-state="active"] { color: #087443; background: #e8f8ee; }
.api-state:is([data-state="exhausted"],[data-state="blocked"],[data-state="invalid"]) { color: #923b07; background: #fff3dd; }
.suffix { font: 14px/1.5 ui-monospace,monospace; color: var(--muted); }
.charge-page { max-width: 920px; margin-inline: auto; font-size: 14px; }
.charge-grid { display: grid; grid-template-columns: minmax(0, 1.6fr) minmax(0, 1fr); gap: var(--gap); align-items: start; }
.charge-grid p { margin-top: 12px; line-height: 1.8; }
.charge-grid .owner { margin-top: 4px; overflow-wrap: anywhere; }
.charge-grid .key-status { margin-top: 20px; }
.charge-grid .hint { background: var(--wash); color: #234881; margin-block: 16px; }
.secret { margin-top: 22px; }
.secret label { color: var(--ink); font-size: 15px; font-weight: 600; }
.secret input[type="password"] { width: 100%; min-height: 46px; }
.secret small { margin-top: 8px; }
.secret button { margin-top: 19px; width: 100%; font-size: 15px; }
.remove summary,.remove button { color: #a2271d; }
.remove p { margin-top: 6px; }
.remove button { min-height: 44px; font-weight: 600; }
.billing p { margin-bottom: 12px; }
.billing a { display: flex; justify-content: space-between; min-height: 48px; border-top: 1px solid var(--line); }
.top a { gap: 5px; min-height: 38px; font-size: 14px; flex: none; }
.period { margin-top: 3px; font-size: 13px; }
.usage .hint { margin-top: 20px; }
.metrics { display: grid; grid-template-columns: 1fr 1fr; margin: 23px 0; background: var(--wash); padding: 21px 0; border-radius: 14px; }
.metrics.paper { grid-template-columns: repeat(3, minmax(0, 1fr)); margin-bottom: 0; }
.metrics div { padding-inline: clamp(16px, 2.3vw, 28px); }
.metrics div + div { border-left: 1px solid #d2dff8; }
.metrics span { display: block; color: var(--muted); font-size: 14px; }
.metrics strong { font-weight: 650; color: #1844a6; display: block; font-size: clamp(24px, 2.4vw, 32px); letter-spacing: -.03em; line-height: 1.35; overflow-wrap: anywhere; margin-top: 4px; }
table { border-collapse: collapse; width: 100%; font-variant-numeric: tabular-nums; font-size: 14px; }
th,td { text-align: right; padding: 15px 0 15px 12px; font-weight: 500; overflow-wrap: anywhere; }
th:first-child { text-align: left; padding-left: 0; }
thead th,td:last-child { color: var(--muted); font-weight: 400; }
thead th { font-size: 13px; padding-block: 8px; }
tbody tr { border-top: 1px solid var(--line); }
tbody tr:last-child > * { padding-bottom: 2px; }
@media (max-width: 820px) {
  .grid { grid-template-columns: minmax(0, 1fr); }
  .column:not(.services) { grid-template-columns: repeat(2,minmax(0, 1fr)); }
  .welcome { grid-template-columns: 1fr; text-align: center; gap: 8px; }
  .illustration { grid-row: 1; margin: auto; width: min(60%, 270px); }
  .welcome p { margin-inline: auto; }
  .intro { padding-block: 32px 48px; }
}
@media (max-width: 680px) {
  .column:not(.services) { grid-template-columns: minmax(0, 1fr); }
  .charge-grid { grid-template-columns: minmax(0, 1fr); }
  .balance > div { display: grid; gap: 5px; }
  .balance small { padding-left: 0; border: 0; }
  .balance a { padding-inline: 14px; }
  .welcome p { font-size: 16px; }
}
@media (max-width: 540px) {
  .width { width: calc(100% - 32px); }
  .nav { min-height: 64px; }
  .logo { font-size: 18px; gap: 8px; }
  .logo svg { width: 30px; height: auto; }
  h1 { font-size: 26px; }
  .heading { margin-bottom: 14px; }
  .top h2 { font-size: 17px; }
  .metrics { padding: 16px 0; margin: 18px 0; }
  .metrics strong { font-size: clamp(18px, 5.1vw, 24px); }
  .metrics div { padding-inline: 12px; }
  .paper div { padding-inline: 8px; text-align: center; }
  .paper span { font-size: 13px; }
  th,td { padding-left: 6px; font-size: 13px; }
  .period,li small { font-size: 12px; }
  .panel { padding: 18px; }
  .message { padding-block: 32px; }
}
`;
