// Admin screens. Every call is checked again on the server, so hiding a tab here is only for tidiness.
const TABS = ["Overview", "Accounts", "Safety", "Verifications", "Orders", "Reviews", "Changes", "Support", "Errors", "Audit"];
const inr = p => "₹" + (p / 100).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const view = () => $("view");
let current = "Overview";

function table(head, rows) {
  return `<div class="tblwrap"><table class="tbl"><thead><tr>${head.map(h => `<th>${esc(h)}</th>`).join("")}</tr></thead><tbody>${rows.join("") || `<tr><td colspan="${head.length}" class="muted">Nothing here.</td></tr>`}</tbody></table></div>`;
}
const td = v => `<td>${esc(v)}</td>`;

const screens = {
  async Overview() {
    const r = await api("/api/admin/summary"); if (!r.ok) return `<p class="status err">Could not load.</p>`;
    const d = r.data, c = (n, l, tab) => tab ? `<button type="button" class="card cardlink" data-tab="${tab}"><b>${esc(n)}</b>${esc(l)}</button>` : `<div class="card"><b>${esc(n)}</b>${esc(l)}</div>`;
    const sum = o => Object.entries(o).map(([k, v]) => `${esc(k.replace(/_/g, " "))}: ${esc(v)}`).join(", ") || "none";
    return `<h2>Overview</h2><div class="cards">
      ${c(d.revenue.active_memberships, "Paid members", "Orders")}${c(d.members.total, "Accounts opened", "Accounts")}${c(d.members.with_profile, "With profile", "Accounts")}${c(d.members.guardian_verified, "Guardian verified", "Accounts")}${c(d.members.suspended, "Suspended", "Accounts")}
      ${c(d.safety.open_flags, "Open safety flags", "Safety")}${c(d.safety.pending_verifications, "Documents to review", "Verifications")}${c(d.safety.open_tickets, "Open support tickets", "Support")}${c(d.safety.open_errors, "Site errors to look at", "Errors")}
      ${c(inr(d.revenue.gross_paise), "Total collected", "Orders")}${c(inr(d.revenue.this_month_gross_paise), "This month", "Orders")}${c(inr(d.revenue.gst_paise), "GST included in total", "Orders")}</div>
      <p class="muted">My interactions: ${sum(d.interests)}</p><p class="muted">Discussion rooms: ${sum(d.rooms)}</p>`;
  },
  async Accounts() {
    const r = await api("/api/admin/members?q=" + encodeURIComponent(screens._q || "")); if (!r.ok) return `<p class="status err">Could not load.</p>`;
    const rows = r.data.members.map(m => `<tr>${td(m.id)}${td(m.display_name || "(no profile)")}${td(m.email)}${td(m.gender || "")}${td(m.trust_score)}${td(m.guardians)}${td(m.paid_until ? "Member until " + m.paid_until : "No plan")}${td(m.status)}
      <td><button class="btn small ${m.status === "active" ? "navybtn" : "gold"}" data-mid="${m.id}" data-to="${m.status === "active" ? "suspended" : "active"}">${m.status === "active" ? "Suspend" : "Reinstate"}</button></td></tr>`);
    return `<h2>Accounts</h2><p class="muted">Everyone who opened an account. Only people with a paid plan are members.</p><form id="memSearch" class="form"><label>Search name or email<input name="q" value="${esc(screens._q || "")}"></label></form>
      <p class="status" id="adminMsg" role="status"></p>${table(["ID", "Name", "Email", "Gender", "Trust", "Guardians", "Membership", "Status", ""], rows)}`;
  },
  async Safety() {
    const r = await api("/api/admin/flags?status=open"); if (!r.ok) return `<p class="status err">Could not load.</p>`;
    const rows = r.data.flags.map(f => `<tr>${td(f.created_at)}${td(f.display_name || f.email)}${td(f.label)}${td(f.excerpt)}${td(f.member_total_flags)}
      <td><button class="btn small navybtn" data-flag="${f.id}">Mark reviewed</button></td></tr>`);
    return `<h2>Contact-sharing violations</h2><p class="muted">Messages blocked in Discussion Rooms. Three in 24 hours pauses the room automatically.</p><p class="status" id="adminMsg" role="status"></p>${table(["When", "Member", "Type", "Blocked text", "Total flags", ""], rows)}`;
  },
  async Verifications() {
    const r = await api("/api/admin/verifications"); if (!r.ok) return `<p class="status err">Could not load.</p>`;
    const rows = r.data.pending.map(v => `<tr>${td(v.display_name || v.email)}${td(v.dob ? v.dob.split("-").reverse().join("-") + " (" + v.age + ")" : (v.age || ""))}${td(v.level)}${td([v.employer, v.employer_city, v.joined_on && "joined " + v.joined_on, v.hr_ref && "HR " + v.hr_ref].filter(Boolean).join(", "))}${td(v.created_at)}
      <td><a href="/api/admin/evidence?member_id=${v.member_id}&level=${v.level}" target="_blank" rel="noopener">View document</a></td>
      <td><button class="btn small gold" data-v="${v.member_id}|${v.level}|approve">Approve</button> <button class="btn small navybtn" data-v="${v.member_id}|${v.level}|reject">Reject</button></td></tr>`);
    return `<h2>Identity and photo checks</h2><p class="muted">Compare the name and date of birth on the document with the profile (shown as dd-mm-yyyy). Work details are for brothers. The file is deleted when you decide.</p><p class="status" id="adminMsg" role="status"></p>${table(["Member", "Date of birth", "Type", "Work details", "Uploaded", "", ""], rows)}`;
  },
  async Orders() {
    const [r, x] = await Promise.all([api("/api/admin/orders"), api("/api/admin/orders?kind=export")]); if (!r.ok) return `<p class="status err">Could not load.</p>`;
    const rows = r.data.orders.map(o => `<tr>${td((o.paid_at || "").slice(0, 10))}${td(o.invoice_no)}${td(o.name)}${td(o.plan_name)}${td(inr(o.amount_paise))}${td(o.membership_end || "")}${td(o.active ? "Active" : "Expired")}</tr>`);
    const xrows = (x.ok ? x.data.orders : []).map(o => `<tr>${td((o.paid_at || "").slice(0, 10))}${td(o.invoice_no)}${td(o.name)}${td(o.plan_name)}${td("$" + (o.amount_minor / 100).toFixed(2))}${td(o.membership_end || "")}${td(o.active ? "Active" : "Expired")}</tr>`);
    return `<h2>Memberships and revenue (India, INR)</h2><p><a class="btn gold small" href="/api/admin/orders?format=csv">Download CSV for the GST sheet</a></p>${table(["Paid", "Invoice", "Customer", "Plan", "Amount", "Ends", "Status"], rows)}
      <h2>Overseas members (PayPal, USD, no GST)</h2><p><a class="btn navybtn small" href="/api/admin/orders?format=csv&kind=export">Download overseas CSV (for your CA)</a></p>${table(["Paid", "Invoice", "Customer", "Plan", "Amount", "Ends", "Status"], xrows)}`;
  },
  async Reviews() {
    const r = await api("/api/admin/reviews"); if (!r.ok) return `<p class="status err">Could not load.</p>`;
    const rows = r.data.reviews.map(v => `<tr>${td(v.created_at)}${td("★".repeat(v.rating))}${td(v.body)}${td([v.show_name, v.show_city].filter(Boolean).join(", "))}
      <td><button class="btn small ghost-dark" data-edit="${v.id}">Edit text</button> <button class="btn small gold" data-rv="${v.id}|approve">Publish</button> <button class="btn small navybtn" data-rv="${v.id}|reject">Hide</button></td></tr>`);
    return `<h2>Member reviews</h2><p class="muted">Publish only genuine, respectful reviews. You may correct spelling or grammar with Edit text (keep the meaning). Nothing is shown until you approve it.</p><p class="status" id="adminMsg" role="status"></p>${table(["When", "Stars", "Review", "Shown as", ""], rows)}`;
  },
  async Changes() {
    const r = await api("/api/admin/changes"); if (!r.ok) return `<p class="status err">Could not load.</p>`;
    const names = { display_name: "Name", dob: "Date of birth", country: "Country", education: "Education", profession: "Profession", origin_father: "Father's origin", origin_mother: "Mother's origin", employer: "Company", employer_city: "Company city", joined_on: "Joining date", hr_ref: "HR reference" };
    const rows = r.data.changes.map(c => `<tr>${td(c.created_at)}${td(c.name || "Member " + c.member_id)}${td(names[c.field] || c.field)}${td(c.old_value)}${td(c.new_value)}
      <td><button class="btn small gold" data-ch="${c.id}|approve">Approve</button> <button class="btn small navybtn" data-ch="${c.id}|reject">Reject</button></td></tr>`);
    return `<h2>Profile changes</h2><p class="muted">Members may edit their written details freely. A change to name, date of birth, country, education, profession, family origin or work details waits here. Compare it with the identity document if in doubt.</p><p class="status" id="adminMsg" role="status"></p>${table(["When", "Member", "Field", "Was", "Wants", ""], rows)}`;
  },
  async Support() {
    const r = await api("/api/admin/tickets?status=open"); if (!r.ok) return `<p class="status err">Could not load.</p>`;
    const rows = r.data.tickets.map(t => `<tr>${td(t.created_at)}${td(t.name)}<td><a href="mailto:${esc(t.email)}">${esc(t.email)}</a></td>${td(t.message)}<td><button class="btn small navybtn" data-t="${t.id}">Close</button></td></tr>`);
    return `<h2>Open support tickets</h2><p class="status" id="adminMsg" role="status"></p>${table(["When", "Name", "Email", "Message", ""], rows)}`;
  },
  async Errors() {
    const r = await api("/api/admin/errors"); if (!r.ok) return `<p class="status err">Could not load.</p>`;
    const rows = r.data.errors.map(x => `<tr>${td(x.created_at)}${td(x.method + " " + x.path)}${td(x.status)}${td(x.message)}<td><button class="btn small navybtn" data-err="${x.id}">Resolved</button></td></tr>`);
    return `<h2>Site errors</h2><p class="muted">The site records its own faults here. Visitors only see a calm message. If the same one keeps appearing, tell your developer.</p>
      <p class="status" id="adminMsg" role="status"></p>${rows.length ? `<p><button class="btn small gold" data-err="all">Mark all resolved</button></p>` : ""}${table(["When", "Request", "Code", "What happened", ""], rows)}`;
  },
  async Audit() {
    const r = await api("/api/admin/audit"); if (!r.ok) return `<p class="status err">Could not load.</p>`;
    return `<h2>Audit log</h2>${table(["When", "Who", "Action", "Detail"], r.data.entries.map(e => `<tr>${td(e.created_at)}${td(e.actor)}${td(e.action)}${td(e.detail)}</tr>`))}`;
  },
};

async function open(tab) {
  current = tab;
  document.querySelectorAll("#tabs button").forEach(b => b.setAttribute("aria-selected", b.textContent === tab));
  view().innerHTML = "<p class='muted'>Loading…</p>";
  view().innerHTML = await screens[tab]();
}

view().addEventListener("click", async e => {
  const tb = e.target.closest("button[data-tab]"); if (tb) { open(tb.dataset.tab); return; }
  const ed = e.target.closest("button[data-edit]"); if (ed) {
    const row = ed.closest("tr"), cell = row.children[2], id = ed.dataset.edit;
    if (ed.dataset.mode !== "on") { cell.innerHTML = `<textarea rows="6" style="width:100%;font:inherit">${esc(cell.textContent)}</textarea>`; ed.textContent = "Save text"; ed.dataset.mode = "on"; return; }
    const text = cell.querySelector("textarea").value.trim();
    const x = await api("/api/admin/reviews", "POST", { id: +id, action: "edit", body: text });
    if (x.ok) await open(current); else say("adminMsg", x.data.error || "Could not save", "err"); return;
  }
  const b = e.target.closest("button[data-mid],button[data-flag],button[data-v],button[data-t],button[data-err],button[data-rv],button[data-ch]"); if (!b) return;
  let r;
  if (b.dataset.mid) r = await api("/api/admin/members", "POST", { id: +b.dataset.mid, status: b.dataset.to });
  else if (b.dataset.flag) r = await api("/api/admin/flags", "POST", { id: +b.dataset.flag });
  else if (b.dataset.err) r = await api("/api/admin/errors", "POST", b.dataset.err === "all" ? { all: true } : { id: +b.dataset.err });
  else if (b.dataset.rv) { const [i, a] = b.dataset.rv.split("|"); r = await api("/api/admin/reviews", "POST", { id: +i, action: a }); }
  else if (b.dataset.ch) { const [i, a] = b.dataset.ch.split("|"); r = await api("/api/admin/changes", "POST", { id: +i, decision: a }); }
  else if (b.dataset.t) r = await api("/api/admin/tickets", "POST", { id: +b.dataset.t, status: "closed" });
  else { const [m, l, d] = b.dataset.v.split("|"); r = await api("/api/admin/verifications", "POST", { member_id: +m, level: l, decision: d }); }
  if (r.ok) await open(current); else say("adminMsg", r.data.error || "Failed", "err");
});
view().addEventListener("submit", e => {
  if (e.target.id !== "memSearch") return;
  e.preventDefault(); screens._q = e.target.elements.q.value.trim(); open("Accounts");
});
$("logoutBtn").addEventListener("click", signOut);

(async function init() {
  const me = await api("/api/me");
  if (!me.ok) return goSignIn();
  if (!me.data.is_admin) { say("gate", "This area is for the PiousHalf team.", "err"); return; }
  $("app").hidden = false;
  $("tabs").innerHTML = TABS.map(t => `<button type="button" role="tab" aria-selected="false">${t}</button>`).join("");
  $("tabs").addEventListener("click", e => { if (e.target.matches("button")) open(e.target.textContent); });
  open("Overview");
})();
