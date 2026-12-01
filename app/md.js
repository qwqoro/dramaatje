// Minimal Markdown → HTML for lesson text: inline emphasis/code, plus tables, lists and headings.

export function esc(s) {
  return String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

const isWS = (c) => c === undefined || /\s/.test(c);
const isPunct = (c) => c !== undefined && /[\p{P}\p{S}]/u.test(c);

// CommonMark's emphasis algorithm for "*" runs (flanking rules + the rule of 3).
function emphasis(s) {
  const parts = [];
  const re = /\*+/g;
  let last = 0, m;
  while ((m = re.exec(s))) {
    if (m.index > last) parts.push({ text: s.slice(last, m.index) });
    const before = s[m.index - 1], after = s[m.index + m[0].length];
    const open = !isWS(after) && (!isPunct(after) || isWS(before) || isPunct(before));
    const close = !isWS(before) && (!isPunct(before) || isWS(after) || isPunct(after));
    parts.push({ n: m[0].length, cnt: m[0].length, open, close, active: true, pre: [], post: [] });
    last = m.index + m[0].length;
  }
  if (last < s.length) parts.push({ text: s.slice(last) });
  const runs = parts.filter((p) => p.n);
  runs.forEach((c, ci) => {
    while (c.close && c.active && c.cnt > 0) {
      let oi = -1;
      for (let j = ci - 1; j >= 0; j--) {
        const o = runs[j];
        if (!o.active || !o.open || !o.cnt) continue;
        if ((o.close || c.open) && (o.n + c.n) % 3 === 0 && !(o.n % 3 === 0 && c.n % 3 === 0)) continue;
        oi = j;
        break;
      }
      if (oi < 0) break;
      const o = runs[oi];
      const use = o.cnt >= 2 && c.cnt >= 2 ? 2 : 1;
      const tag = use === 2 ? "strong" : "em";
      o.cnt -= use;
      c.cnt -= use;
      o.post.unshift(`<${tag}>`);
      c.pre.push(`</${tag}>`);
      for (let k = oi + 1; k < ci; k++) runs[k].active = false;
    }
  });
  return parts.map((p) => (p.n ? p.pre.join("") + "*".repeat(p.cnt) + p.post.join("") : p.text)).join("");
}

export function inline(s) {
  let h = esc(s).replace(/\\\*/g, "\u0000");
  const codes = [];
  h = h.replace(/`([^`]+)`/g, (_, c) => { codes.push(c); return `\u0001${codes.length - 1}\u0001`; });
  h = emphasis(h);
  h = h.replace(/\u0001(\d+)\u0001/g, (_, i) => `<code>${codes[i]}</code>`);
  return h.replace(/\u0000/g, "*");
}

function table(rows) {
  const cells = (r) => r.trim().replace(/^\||\|$/g, "").split(" | ").map((c) => c.trim());
  const [head, , ...body] = rows;
  const th = cells(head).map((c) => `<th>${inline(c)}</th>`).join("");
  const tb = body.map((r) => `<tr>${cells(r).map((c) => `<td>${inline(c)}</td>`).join("")}</tr>`).join("");
  return `<div class="table-wrap"><table><thead><tr>${th}</tr></thead><tbody>${tb}</tbody></table></div>`;
}

export function block(src) {
  const lines = String(src ?? "").split("\n");
  const out = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim() || line.trim() === "---") { i++; continue; }
    if (line.trim().startsWith("|")) {
      const rows = [];
      while (i < lines.length && lines[i].trim().startsWith("|")) rows.push(lines[i++]);
      out.push(rows.length >= 2 ? table(rows) : `<p>${inline(rows[0])}</p>`);
      continue;
    }
    const h = line.match(/^(#{1,4})\s+(.*)$/);
    if (h) { out.push(`<h4>${inline(h[2])}</h4>`); i++; continue; }
    if (/^\s*(-|\d+\.)\s+/.test(line)) {
      const ordered = /^\s*\d+\./.test(line);
      const items = [];
      while (i < lines.length && /^\s*(-|\d+\.)\s+/.test(lines[i])) {
        items.push(lines[i].replace(/^\s*(-|\d+\.)\s+/, ""));
        i++;
      }
      const tag = ordered ? "ol" : "ul";
      out.push(`<${tag}>${items.map((t) => `<li>${inline(t)}</li>`).join("")}</${tag}>`);
      continue;
    }
    const para = [];
    while (i < lines.length && lines[i].trim() && !lines[i].trim().startsWith("|") && !/^\s*(-|\d+\.)\s+/.test(lines[i]) && !/^#{1,4}\s/.test(lines[i])) {
      para.push(lines[i++]);
    }
    out.push(`<p>${inline(para.join(" "))}</p>`);
  }
  return out.join("");
}
