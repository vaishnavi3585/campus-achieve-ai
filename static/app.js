const STUDENT_CATS = [
  "Internship",
  "Hackathon",
  "Workshop",
  "Sports",
  "NSS",
  "Nakshatra",
  "Technical Competition",
  "Certification",
];

const FACULTY_CATS = [
  "Publication",
  "Research Project",
  "Patent",
  "Grant",
  "Workshop / FDP",
  "Award",
];

const ALL_CATS = [...STUDENT_CATS, ...FACULTY_CATS];

let state = {
  token: sessionStorage.getItem("ca_token") || "",
  user: null,
  myViewMode: "grid",
  charts: {},
};

function initials(name) {
  return (name || "U")
    .split(" ")
    .map((p) => p[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();
}

function escapeHtml(str) {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function showToast(msg) {
  const el = document.getElementById("toast");
  el.textContent = msg;
  el.classList.remove("hidden");
  clearTimeout(showToast._t);
  showToast._t = setTimeout(() => el.classList.add("hidden"), 3000);
}

async function api(path, opts = {}) {
  const headers = opts.headers ? { ...opts.headers } : {};
  if (state.token) headers["Authorization"] = `Bearer ${state.token}`;
  if (!(opts.body instanceof FormData) && !headers["Content-Type"] && opts.body) {
    headers["Content-Type"] = "application/json";
  }
  const res = await fetch(path, { ...opts, headers });
  if (res.status === 401) {
    logout(true);
    throw new Error("Session expired. Please sign in again.");
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.detail || "Request failed");
  return data;
}

// Auth tabs
document.querySelectorAll(".auth-tab").forEach((tab) => {
  tab.addEventListener("click", () => {
    document.querySelectorAll(".auth-tab").forEach((t) => t.classList.remove("active"));
    tab.classList.add("active");
    const target = tab.dataset.tab;
    document.getElementById("login-form").classList.toggle("hidden", target !== "login");
    document.getElementById("register-form").classList.toggle("hidden", target !== "register");
  });
});

window.demoLogin = async function (username) {
  document.getElementById("login-username").value = username;
  document.getElementById("login-password").value = "Campus@123";
  await handleLogin(username, "Campus@123");
};

async function handleLogin(username, password) {
  const errEl = document.getElementById("login-error");
  errEl.classList.add("hidden");
  try {
    const data = await api("/api/auth/login", {
      method: "POST",
      body: JSON.stringify({ username, password }),
    });
    state.token = data.token;
    state.user = data.user;
    sessionStorage.setItem("ca_token", state.token);
    enterApp();
  } catch (e) {
    errEl.textContent = e.message;
    errEl.classList.remove("hidden");
  }
}

document.getElementById("login-form").addEventListener("submit", (e) => {
  e.preventDefault();
  handleLogin(
    document.getElementById("login-username").value.trim(),
    document.getElementById("login-password").value
  );
});

document.getElementById("register-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const errEl = document.getElementById("reg-error");
  errEl.classList.add("hidden");
  try {
    const payload = {
      role: document.getElementById("reg-role").value,
      username: document.getElementById("reg-username").value.trim(),
      full_name: document.getElementById("reg-fullname").value.trim(),
      email: document.getElementById("reg-email").value.trim(),
      department: document.getElementById("reg-dept").value.trim(),
      roll_or_emp_id: document.getElementById("reg-id").value.trim(),
      semester_or_designation: document.getElementById("reg-desig").value.trim(),
      password: document.getElementById("reg-password").value,
    };
    const data = await api("/api/auth/register", {
      method: "POST",
      body: JSON.stringify(payload),
    });
    state.token = data.token;
    state.user = data.user;
    sessionStorage.setItem("ca_token", state.token);
    enterApp();
    showToast("Account created!");
  } catch (err) {
    errEl.textContent = err.message;
    errEl.classList.remove("hidden");
  }
});

window.logout = function logout(silent = false) {
  state.token = "";
  state.user = null;
  sessionStorage.removeItem("ca_token");
  localStorage.removeItem("ca_token");
  document.getElementById("app-shell").classList.add("hidden");
  document.getElementById("auth-view").classList.remove("hidden");
  if (!silent) showToast("Signed out");
}

document.getElementById("logout-btn").addEventListener("click", () => logout(false));

// Navigation
const VIEW_TITLES = {
  overview: "Dashboard Overview",
  records: "My Records & Timeline",
  explore: "Campus Records Explorer",
  verify: "Verification Queue",
  ml: "ML Analytics — K-Means Clustering",
  directory: "Student & Faculty Directory",
  profile: "Profile, QR Code & PDF Export",
};

window.switchView = function (view) {
  document.querySelectorAll(".view-section").forEach((s) => s.classList.add("hidden"));
  document.getElementById(`view-${view}`).classList.remove("hidden");
  document.querySelectorAll(".nav-item").forEach((b) => {
    b.classList.toggle("active", b.dataset.view === view);
  });
  document.getElementById("view-title").textContent = VIEW_TITLES[view] || "Dashboard";
  document.getElementById("sidebar").classList.remove("open");

  if (view === "overview") loadOverview();
  else if (view === "records") loadMyRecords();
  else if (view === "explore") loadExploreRecords();
  else if (view === "verify") loadVerifyQueue();
  else if (view === "ml") loadMLClusters();
  else if (view === "directory") loadDirectory();
  else if (view === "profile") loadProfileView();
};

document.querySelectorAll(".nav-item").forEach((btn) => {
  btn.addEventListener("click", () => switchView(btn.dataset.view));
});

document.getElementById("menu-toggle").addEventListener("click", () => {
  document.getElementById("sidebar").classList.toggle("open");
});

function populateCategoryDropdowns() {
  const mySelect = document.getElementById("my-cat-filter");
  const expSelect = document.getElementById("exp-cat-filter");
  const addSelect = document.getElementById("rec-category");

  mySelect.innerHTML = '<option value="">All Categories</option>';
  expSelect.innerHTML = '<option value="">All Categories</option>';
  ALL_CATS.forEach((c) => {
    mySelect.innerHTML += `<option value="${c}">${c}</option>`;
    expSelect.innerHTML += `<option value="${c}">${c}</option>`;
  });

  const roleCats = state.user?.role === "faculty" ? FACULTY_CATS : STUDENT_CATS;
  addSelect.innerHTML = "";
  roleCats.forEach((c) => {
    addSelect.innerHTML += `<option value="${c}">${c}</option>`;
  });
  if (state.user?.role === "admin") {
    ALL_CATS.forEach((c) => {
      if (!roleCats.includes(c)) addSelect.innerHTML += `<option value="${c}">${c}</option>`;
    });
  }
}

function enterApp() {
  document.getElementById("auth-view").classList.add("hidden");
  document.getElementById("app-shell").classList.remove("hidden");

  const u = state.user;
  document.getElementById("sidebar-user").innerHTML = `
    <span class="avatar" style="background:${u.avatar_color}">${initials(u.full_name)}</span>
    <div>
      <strong>${escapeHtml(u.full_name)}</strong>
      <small>${escapeHtml(u.role)} · ${escapeHtml(u.department)}</small>
    </div>
  `;

  const isFacultyOrAdmin = u.role === "faculty" || u.role === "admin";
  document.getElementById("nav-explore").classList.toggle("hidden", !isFacultyOrAdmin);
  document.getElementById("nav-verify").classList.toggle("hidden", !isFacultyOrAdmin);
  document.getElementById("nav-ml").classList.toggle("hidden", !isFacultyOrAdmin);
  document.getElementById("nav-directory").classList.toggle("hidden", !isFacultyOrAdmin);
  document.getElementById("overview-leaderboard-card").classList.toggle("hidden", !isFacultyOrAdmin);

  populateCategoryDropdowns();
  loadNotifications();
  switchView("overview");
}

// Notifications
async function loadNotifications() {
  try {
    const data = await api("/api/notifications");
    const countEl = document.getElementById("notif-count");
    countEl.textContent = data.unread_count;
    countEl.classList.toggle("hidden", data.unread_count === 0);

    const listEl = document.getElementById("notif-list");
    if (!data.notifications.length) {
      listEl.innerHTML = '<div class="notif-item muted">No notifications yet.</div>';
      return;
    }
    listEl.innerHTML = data.notifications
      .map(
        (n) => `
      <div class="notif-item ${n.is_read ? "" : "unread"}">
        <strong>${escapeHtml(n.title)}</strong>
        <div>${escapeHtml(n.message)}</div>
      </div>`
      )
      .join("");
  } catch (_) {}
}

document.getElementById("notif-btn").addEventListener("click", (e) => {
  e.stopPropagation();
  document.getElementById("notif-dropdown").classList.toggle("hidden");
});
document.addEventListener("click", () => {
  document.getElementById("notif-dropdown").classList.add("hidden");
});
document.getElementById("mark-read-btn").addEventListener("click", async (e) => {
  e.stopPropagation();
  await api("/api/notifications/read", { method: "POST" });
  loadNotifications();
});

// Overview
async function loadOverview() {
  const [overview, mine] = await Promise.all([
    api("/api/analytics/overview"),
    api("/api/records?scope=mine"),
  ]);

  const k = overview.kpis;
  const isCampusScope = overview.scope === "campus";
  const u = state.user;
  const pendingBadge = document.getElementById("pending-badge");
  pendingBadge.textContent = k.pending_records;
  pendingBadge.classList.toggle("hidden", !isCampusScope || k.pending_records === 0);

  document.getElementById("overview-hero").innerHTML = `
    <div>
      <div class="hero-tags">
        <span class="hero-tag">🎓 SDG 4 · Quality Education</span>
        <span class="hero-tag" style="text-transform:uppercase;">${escapeHtml(u.role)} Portal</span>
        <span class="hero-tag">${escapeHtml(u.department)}</span>
      </div>
      <h2>Welcome, ${escapeHtml(u.full_name)}</h2>
      <p>${
        isCampusScope
          ? "Faculty & Coordinator View — Review student submissions, run K-Means talent clustering, and manage your own academic achievements."
          : "Student Portfolio View — Upload certificates (Internship, Hackathon, Workshop, Sports, NSS, Nakshatra) and share your verified QR portfolio."
      }</p>
    </div>
    <div class="hero-cta-group">
      <button class="btn btn-glass btn-sm" onclick="document.getElementById('open-add-modal').click()">+ Upload Certificate</button>
      <button class="btn btn-glass btn-sm" onclick="switchView('profile')">📱 My QR Portfolio</button>
      ${
        isCampusScope
          ? `<button class="btn btn-glass btn-sm" onclick="switchView('ml')">🤖 K-Means Clusters</button>`
          : ""
      }
    </div>
  `;

  document.getElementById("kpi-grid").innerHTML = isCampusScope
    ? `
    <div class="kpi-card">
      <div class="kpi-label">Total Campus Records</div>
      <div class="kpi-val">${k.total_records}</div>
      <div class="kpi-sub">${k.total_students} Students · ${k.total_faculty} Faculty</div>
    </div>
    <div class="kpi-card kpi-success">
      <div class="kpi-label">Verified Achievements</div>
      <div class="kpi-val" style="color:var(--success)">${k.verified_records}</div>
      <div class="kpi-sub">${k.verification_rate}% verification rate</div>
    </div>
    <div class="kpi-card kpi-warning">
      <div class="kpi-label">Pending Verification</div>
      <div class="kpi-val" style="color:var(--warning)">${k.pending_records}</div>
      <div class="kpi-sub">Awaiting faculty/admin review</div>
    </div>
    <div class="kpi-card kpi-purple">
      <div class="kpi-label">My Faculty Records</div>
      <div class="kpi-val" style="color:#7c3aed">${mine.records.length}</div>
      <div class="kpi-sub">${mine.records.filter((r) => r.status === "verified").length} verified</div>
    </div>
  `
    : `
    <div class="kpi-card">
      <div class="kpi-label">My Total Records</div>
      <div class="kpi-val">${k.total_records}</div>
      <div class="kpi-sub">Submitted certificates</div>
    </div>
    <div class="kpi-card kpi-success">
      <div class="kpi-label">Verified Achievements</div>
      <div class="kpi-val" style="color:var(--success)">${k.verified_records}</div>
      <div class="kpi-sub">${k.verification_rate}% verification rate</div>
    </div>
    <div class="kpi-card kpi-warning">
      <div class="kpi-label">Pending Verification</div>
      <div class="kpi-val" style="color:var(--warning)">${k.pending_records}</div>
      <div class="kpi-sub">Awaiting faculty review</div>
    </div>
    <div class="kpi-card kpi-purple">
      <div class="kpi-label">My Achievement Score</div>
      <div class="kpi-val" style="color:#7c3aed">${k.total_points || 0}</div>
      <div class="kpi-sub">Total points earned</div>
    </div>
  `;

  renderCategoryChart(overview.by_category);
  renderMonthChart(overview.by_month);

  const myRecent = mine.records.slice(0, 4);
  document.getElementById("overview-my-records").innerHTML = myRecent.length
    ? myRecent
        .map(
          (r) => `
      <div style="display:flex;justify-content:space-between;align-items:center;padding:9px 0;border-bottom:1px solid #f1f5f9;">
        <div>
          <strong style="font-size:0.9rem;">${escapeHtml(r.title)}</strong>
          <div class="muted">${escapeHtml(r.category)} · ${escapeHtml(r.event_date)}</div>
        </div>
        <span class="status-pill status-${r.status}">${r.status}</span>
      </div>`
        )
        .join("")
    : '<p class="muted">No records yet. Click "+ Add Record" to start!</p>';

  document.getElementById("overview-leaderboard").innerHTML = overview.leaderboard
    .slice(0, 5)
    .map(
      (s, i) => `
    <div style="display:flex;justify-content:space-between;align-items:center;padding:8px 0;border-bottom:1px solid #f1f5f9;">
      <div style="display:flex;align-items:center;gap:10px;">
        <strong style="width:20px;color:var(--muted);">#${i + 1}</strong>
        <span class="avatar" style="width:30px;height:30px;font-size:0.75rem;background:${s.avatar_color}">${initials(s.full_name)}</span>
        <div>
          <strong style="font-size:0.88rem;">${escapeHtml(s.full_name)}</strong>
          <div class="muted" style="font-size:0.76rem;">${escapeHtml(s.department)}</div>
        </div>
      </div>
      <strong>${s.total_points} pts</strong>
    </div>`
    )
    .join("");
}

function renderCategoryChart(rows) {
  if (state.charts.cat) state.charts.cat.destroy();
  const ctx = document.getElementById("chart-category");
  state.charts.cat = new Chart(ctx, {
    type: "bar",
    data: {
      labels: rows.map((r) => r.category),
      datasets: [
        {
          label: "Records",
          data: rows.map((r) => r.count),
          backgroundColor: [
            "#4f46e5", "#0ea5e9", "#10b981", "#f59e0b",
            "#8b5cf6", "#ec4899", "#14b8a6", "#6366f1",
          ],
          borderRadius: 8,
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: { legend: { display: false } },
      scales: { y: { beginAtZero: true, ticks: { stepSize: 1 } } },
    },
  });
}

function renderMonthChart(rows) {
  if (state.charts.month) state.charts.month.destroy();
  const ctx = document.getElementById("chart-month");
  state.charts.month = new Chart(ctx, {
    type: "line",
    data: {
      labels: rows.map((r) => r.month),
      datasets: [
        {
          label: "Achievements",
          data: rows.map((r) => r.count),
          borderColor: "#10b981",
          backgroundColor: "rgba(16,185,129,0.15)",
          fill: true,
          tension: 0.35,
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: { legend: { display: false } },
      scales: { y: { beginAtZero: true, ticks: { stepSize: 1 } } },
    },
  });
}

// Record Card Renderer
function renderRecordCard(r, options = {}) {
  const certLink = r.certificate_file
    ? `<a class="link-btn" href="/uploads/${encodeURIComponent(r.certificate_file)}" target="_blank">📄 Certificate</a>`
    : r.credential_url
    ? `<a class="link-btn" href="${escapeHtml(r.credential_url)}" target="_blank">🔗 Credential</a>`
    : "";

  const canDelete = options.allowDelete && (r.user_id === state.user.id || state.user.role === "admin");
  const deleteBtn = canDelete
    ? `<button class="btn btn-outline btn-sm" onclick="deleteRecord(${r.id})">Delete</button>`
    : "";

  const verifyActions = options.allowVerify
    ? `<div style="display:flex;gap:6px;">
         <button class="btn btn-success btn-sm" onclick="verifyRecord(${r.id}, 'verified')">✓ Verify</button>
         <button class="btn btn-danger btn-sm" onclick="verifyRecord(${r.id}, 'rejected')">✕ Reject</button>
       </div>`
    : "";

  return `
    <div class="rec-card">
      <div class="rec-top">
        <span class="cat-pill">${escapeHtml(r.category)}</span>
        <span class="status-pill status-${r.status}">${r.status}</span>
      </div>
      <h4 class="rec-title">${escapeHtml(r.title)}</h4>
      <div class="rec-meta">
        ${options.showOwner ? `<strong>${escapeHtml(r.owner_name)}</strong> (${escapeHtml(r.owner_role)}) · ` : ""}
        ${escapeHtml(r.organization)} · ${escapeHtml(r.level)} · ${escapeHtml(r.event_date)}
      </div>
      <div class="rec-meta">Outcome: <strong>${escapeHtml(r.outcome)}</strong> · <strong>${r.points} pts</strong></div>
      ${r.description ? `<p class="rec-desc">${escapeHtml(r.description)}</p>` : ""}
      ${r.verifier_note ? `<div class="muted" style="font-size:0.78rem;">Note: ${escapeHtml(r.verifier_note)}</div>` : ""}
      <div class="rec-foot">
        <div>${certLink}</div>
        <div style="display:flex;gap:8px;align-items:center;">
          ${deleteBtn}
          ${verifyActions}
        </div>
      </div>
    </div>
  `;
}

// My Records
async function loadMyRecords() {
  const q = new URLSearchParams({
    scope: "mine",
    search: document.getElementById("my-search").value,
    category: document.getElementById("my-cat-filter").value,
    status: document.getElementById("my-status-filter").value,
  });
  const data = await api(`/api/records?${q}`);
  const container = document.getElementById("my-records-container");
  container.className = state.myViewMode === "timeline" ? "timeline-list" : "records-grid";
  container.innerHTML = data.records.length
    ? data.records.map((r) => renderRecordCard(r, { allowDelete: true })).join("")
    : '<p class="muted">No matching records found.</p>';
}

["my-search", "my-cat-filter", "my-status-filter"].forEach((id) => {
  document.getElementById(id).addEventListener("input", () => {
    const val = document.getElementById("my-cat-filter").value;
    document.querySelectorAll("#cert-section-pills button").forEach((b) => {
      b.classList.toggle("active", b.dataset.sec === val);
    });
    loadMyRecords();
  });
});

document.querySelectorAll("#cert-section-pills button").forEach((btn) => {
  btn.addEventListener("click", () => {
    document.querySelectorAll("#cert-section-pills button").forEach((b) => b.classList.remove("active"));
    btn.classList.add("active");
    document.getElementById("my-cat-filter").value = btn.dataset.sec;
    loadMyRecords();
  });
});

document.getElementById("toggle-grid").addEventListener("click", () => {
  state.myViewMode = "grid";
  document.getElementById("toggle-grid").classList.add("active");
  document.getElementById("toggle-timeline").classList.remove("active");
  loadMyRecords();
});
document.getElementById("toggle-timeline").addEventListener("click", () => {
  state.myViewMode = "timeline";
  document.getElementById("toggle-timeline").classList.add("active");
  document.getElementById("toggle-grid").classList.remove("active");
  loadMyRecords();
});

// Explore Records
async function loadExploreRecords() {
  const q = new URLSearchParams({
    scope: "all",
    search: document.getElementById("exp-search").value,
    category: document.getElementById("exp-cat-filter").value,
    level: document.getElementById("exp-level-filter").value,
    status: document.getElementById("exp-status-filter").value,
  });
  const data = await api(`/api/records?${q}`);
  const container = document.getElementById("explore-records-container");
  container.innerHTML = data.records.length
    ? data.records.map((r) => renderRecordCard(r, { showOwner: true })).join("")
    : '<p class="muted">No campus records match your filters.</p>';
}
["exp-search", "exp-cat-filter", "exp-level-filter", "exp-status-filter"].forEach((id) => {
  document.getElementById(id).addEventListener("input", loadExploreRecords);
});

// Delete & Verify
window.deleteRecord = async function (id) {
  if (!confirm("Delete this record?")) return;
  await api(`/api/records/${id}`, { method: "DELETE" });
  showToast("Record deleted");
  loadMyRecords();
};

async function loadVerifyQueue() {
  const data = await api("/api/records?scope=pending");
  const list = document.getElementById("verify-list");
  list.innerHTML = data.records.length
    ? data.records
        .map((r) => renderRecordCard(r, { showOwner: true, allowVerify: true }))
        .join("")
    : '<p class="muted">All caught up! No pending records in the verification queue.</p>';
}

window.verifyRecord = async function (id, status) {
  const note =
    status === "rejected"
      ? prompt("Reason for rejection (optional):") || "Please re-upload valid proof."
      : "Verified by faculty/coordinator.";
  try {
    await api(`/api/records/${id}/verify`, {
      method: "POST",
      body: JSON.stringify({ status, verifier_note: note }),
    });
    showToast(`Record marked as ${status}`);
    loadVerifyQueue();
    loadOverview();
  } catch (e) {
    showToast(e.message);
  }
};

// Add Record Modal
const addModal = document.getElementById("add-modal");
document.getElementById("open-add-modal").addEventListener("click", () => {
  document.getElementById("rec-date").value = new Date().toISOString().slice(0, 10);
  addModal.classList.remove("hidden");
});
["close-add-modal", "cancel-add-modal"].forEach((id) => {
  document.getElementById(id).addEventListener("click", () => addModal.classList.add("hidden"));
});

document.getElementById("add-record-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const errEl = document.getElementById("add-rec-error");
  errEl.classList.add("hidden");
  const fd = new FormData();
  fd.append("title", document.getElementById("rec-title").value.trim());
  fd.append("category", document.getElementById("rec-category").value);
  fd.append("level", document.getElementById("rec-level").value);
  fd.append("organization", document.getElementById("rec-org").value.trim());
  fd.append("event_date", document.getElementById("rec-date").value);
  fd.append("outcome", document.getElementById("rec-outcome").value.trim());
  fd.append("points", document.getElementById("rec-points").value);
  fd.append("credential_url", document.getElementById("rec-url").value.trim());
  fd.append("description", document.getElementById("rec-desc").value.trim());
  const fileInput = document.getElementById("rec-file");
  if (fileInput.files[0]) fd.append("certificate", fileInput.files[0]);

  try {
    await api("/api/records", { method: "POST", body: fd });
    addModal.classList.add("hidden");
    e.target.reset();
    showToast("Record submitted!");
    loadMyRecords();
    loadOverview();
  } catch (err) {
    errEl.textContent = err.message;
    errEl.classList.remove("hidden");
  }
});

// ML Analytics (K-Means)
async function loadMLClusters() {
  const k = document.getElementById("ml-k-select").value;
  const data = await api(`/api/analytics/clusters?k=${k}`);

  document.getElementById("ml-metrics-grid").innerHTML = `
    <div class="kpi-card">
      <div class="kpi-label">Clusters (K)</div>
      <div class="kpi-val">${data.k}</div>
      <div class="kpi-sub">K-Means (scikit-learn)</div>
    </div>
    <div class="kpi-card">
      <div class="kpi-label">Silhouette Score</div>
      <div class="kpi-val" style="color:var(--success)">${data.silhouette_score}</div>
      <div class="kpi-sub">Cluster separation quality (-1 to 1)</div>
    </div>
    <div class="kpi-card">
      <div class="kpi-label">WCSS (Inertia)</div>
      <div class="kpi-val" style="color:var(--primary)">${data.wcss}</div>
      <div class="kpi-sub">Within-Cluster Sum of Squares</div>
    </div>
    <div class="kpi-card">
      <div class="kpi-label">Students Clustered</div>
      <div class="kpi-val">${data.students.length}</div>
      <div class="kpi-sub">Across 4 achievement features</div>
    </div>
  `;

  // Scatter chart
  if (state.charts.clusters) state.charts.clusters.destroy();
  const grouped = {};
  data.students.forEach((s) => {
    if (!grouped[s.cluster_label]) {
      grouped[s.cluster_label] = {
        label: s.cluster_label,
        backgroundColor: s.cluster_color || "#4f46e5",
        data: [],
      };
    }
    grouped[s.cluster_label].data.push({
      x: s.total_points,
      y: s.category_diversity,
      name: s.full_name,
    });
  });

  state.charts.clusters = new Chart(document.getElementById("chart-clusters"), {
    type: "scatter",
    data: { datasets: Object.values(grouped) },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        tooltip: {
          callbacks: {
            label: (ctx) => `${ctx.raw.name}: ${ctx.raw.x} pts, ${ctx.raw.y} categories`,
          },
        },
      },
      scales: {
        x: { title: { display: true, text: "Total Achievement Points" }, beginAtZero: true },
        y: { title: { display: true, text: "Category Diversity" }, beginAtZero: true, ticks: { stepSize: 1 } },
      },
    },
  });

  document.getElementById("ml-cluster-cards").innerHTML = data.cluster_summary
    .map(
      (c) => `
    <div class="cluster-summary-item">
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:4px;">
        <span class="cluster-pill" style="background:${c.color}">${escapeHtml(c.label)}</span>
        <strong>${c.count} students · Avg ${c.avg_points} pts</strong>
      </div>
      <div class="muted">${escapeHtml(c.recommendation)}</div>
    </div>`
    )
    .join("");

  document.querySelector("#ml-student-table tbody").innerHTML = data.students
    .map(
      (s) => `
    <tr>
      <td><strong>${escapeHtml(s.full_name)}</strong></td>
      <td>${escapeHtml(s.department)}</td>
      <td>${s.total_records}</td>
      <td>${s.national_intl_count}</td>
      <td>${s.category_diversity}</td>
      <td><strong>${s.total_points}</strong></td>
      <td><span class="cluster-pill" style="background:${s.cluster_color}">${escapeHtml(s.cluster_label)}</span></td>
    </tr>`
    )
    .join("");
}

document.getElementById("ml-k-select").addEventListener("change", loadMLClusters);

// Directory
async function loadDirectory() {
  const role = document.getElementById("dir-role-filter").value;
  const data = await api(`/api/directory?role=${role}`);
  document.getElementById("directory-grid").innerHTML = data.profiles
    .map(
      (p) => `
    <div class="dir-card">
      <div class="dir-head">
        <span class="avatar" style="background:${p.avatar_color}">${initials(p.full_name)}</span>
        <div>
          <strong>${escapeHtml(p.full_name)}</strong>
          <div class="muted" style="text-transform:capitalize;">${escapeHtml(p.role)} · ${escapeHtml(p.department)}</div>
        </div>
      </div>
      <div class="muted">${escapeHtml(p.semester_or_designation || p.qualifications || "")}</div>
      <div style="display:flex;justify-content:space-between;font-size:0.85rem;margin-top:auto;padding-top:8px;border-top:1px solid #f1f5f9;">
        <span><strong>${p.verified_records}</strong> verified</span>
        <span><strong>${p.total_points}</strong> pts</span>
        <a class="link-btn" href="/profile/${encodeURIComponent(p.username)}" target="_blank">QR Portfolio →</a>
      </div>
    </div>`
    )
    .join("");
}
document.getElementById("dir-role-filter").addEventListener("change", loadDirectory);

// Profile, QR & PDF
function loadProfileView() {
  const u = state.user;
  document.getElementById("prof-name").value = u.full_name || "";
  document.getElementById("prof-dept").value = u.department || "";
  document.getElementById("prof-id").value = u.roll_or_emp_id || "";
  document.getElementById("prof-desig").value = u.semester_or_designation || "";
  document.getElementById("prof-qual").value = u.qualifications || "";
  document.getElementById("prof-skills").value = u.skills_or_research || "";
  document.getElementById("prof-bio").value = u.bio || "";

  const publicUrl = `${window.location.origin}/profile/${encodeURIComponent(u.username)}`;
  document.getElementById("qr-url-text").textContent = publicUrl;
  document.getElementById("open-public-link").href = publicUrl;

  const qrBox = document.getElementById("qrcode-box");
  qrBox.innerHTML = "";
  new QRCode(qrBox, {
    text: publicUrl,
    width: 170,
    height: 170,
    colorDark: "#0f172a",
    colorLight: "#ffffff",
  });
}

document.getElementById("profile-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const payload = {
    full_name: document.getElementById("prof-name").value.trim(),
    department: document.getElementById("prof-dept").value.trim(),
    roll_or_emp_id: document.getElementById("prof-id").value.trim(),
    semester_or_designation: document.getElementById("prof-desig").value.trim(),
    qualifications: document.getElementById("prof-qual").value.trim(),
    skills_or_research: document.getElementById("prof-skills").value.trim(),
    bio: document.getElementById("prof-bio").value.trim(),
  };
  const data = await api("/api/profile", { method: "PUT", body: JSON.stringify(payload) });
  state.user = data.user;
  showToast("Profile updated!");
  enterApp();
  switchView("profile");
});

window.exportPortfolioPDF = function () {
  const publicUrl = `${window.location.origin}/profile/${encodeURIComponent(state.user.username)}`;
  const win = window.open(publicUrl, "_blank");
  if (win) {
    win.addEventListener("load", () => win.print());
  }
};

// Bootstrap
(async function init() {
  if (state.token) {
    try {
      const data = await api("/api/auth/me");
      state.user = data.user;
      enterApp();
    } catch (_) {
      logout(true);
    }
  }
})();
