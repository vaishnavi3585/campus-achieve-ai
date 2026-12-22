import React, { useEffect, useState } from "react";
import {
  Award,
  BarChart3,
  CheckCircle2,
  Clock,
  Download,
  Eye,
  FileSpreadsheet,
  FileText,
  GraduationCap,
  LogOut,
  PlusCircle,
  Search,
  ShieldCheck,
  Sparkles,
  Upload,
  Users,
  XCircle,
} from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
  ZAxis,
} from "recharts";
import { apiFetch, downloadReport, getToken, setToken } from "./api";

const CATEGORIES = ["Internship", "Workshop", "NSS", "Sports", "Nakshatra", "Other"];
const CAT_COLORS = ["#1e3a8a", "#2563eb", "#059669", "#d97706", "#7c3aed", "#475569"];

function StatusBadge({ status }) {
  const cls =
    status === "verified"
      ? "badge badge-verified"
      : status === "rejected"
      ? "badge badge-rejected"
      : "badge badge-pending";
  return <span className={cls}>{status.toUpperCase()}</span>;
}

export default function App() {
  const [user, setUser] = useState(null);
  const [authTab, setAuthTab] = useState("login");
  const [authErr, setAuthErr] = useState("");
  const [loginForm, setLoginForm] = useState({ username: "", password: "" });
  const [regForm, setRegForm] = useState({
    role: "student",
    username: "",
    full_name: "",
    email: "",
    prn: "",
    department: "AIML",
    semester_or_designation: "",
    password: "",
  });

  const [tab, setTab] = useState("dashboard");
  const [facultyData, setFacultyData] = useState(null);
  const [studentData, setStudentData] = useState(null);
  const [certs, setCerts] = useState([]);
  const [filters, setFilters] = useState({ search: "", category: "", department: "", status: "" });
  const [clusterK, setClusterK] = useState(3);
  const [selectedCert, setSelectedCert] = useState(null);
  const [selectedStudent, setSelectedStudent] = useState(null);
  const [remarks, setRemarks] = useState("");
  const [showUpload, setShowUpload] = useState(false);

  // Upload form + Live AI analysis state
  const [form, setForm] = useState({
    title: "",
    category: "",
    organization: "",
    event_date: new Date().toISOString().slice(0, 10),
    level: "University",
    points: 25,
    description: "",
    file: null,
  });
  const [aiPreview, setAiPreview] = useState(null);
  const [aiLoading, setAiLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (getToken()) {
      apiFetch("/api/auth/me")
        .then((d) => setUser(d.user))
        .catch(() => setToken(""));
    }
  }, []);

  useEffect(() => {
    if (!user) return;
    loadData();
  }, [user, filters, clusterK]);

  async function loadData() {
    if (user.role === "student") {
      const sd = await apiFetch("/api/student/dashboard");
      setStudentData(sd);
      setCerts(sd.certificates);
    } else {
      const q = new URLSearchParams(
        Object.fromEntries(Object.entries(filters).filter(([, v]) => v))
      ).toString();
      const [fd, cr] = await Promise.all([
        apiFetch(`/api/faculty/dashboard?k=${clusterK}`),
        apiFetch(`/api/certificates${q ? `?${q}` : ""}`),
      ]);
      setFacultyData(fd);
      setCerts(cr.certificates);
    }
  }

  async function handleLogin(e, override) {
    if (e) e.preventDefault();
    setAuthErr("");
    try {
      const body = override || loginForm;
      const res = await apiFetch("/api/auth/login", {
        method: "POST",
        body: JSON.stringify(body),
      });
      setToken(res.token);
      setUser(res.user);
      setTab("dashboard");
    } catch (err) {
      setAuthErr(err.message);
    }
  }

  async function handleRegister(e) {
    e.preventDefault();
    setAuthErr("");
    try {
      const res = await apiFetch("/api/auth/register", {
        method: "POST",
        body: JSON.stringify(regForm),
      });
      setToken(res.token);
      setUser(res.user);
      setTab("dashboard");
    } catch (err) {
      setAuthErr(err.message);
    }
  }

  function logout() {
    setToken("");
    setUser(null);
    setFacultyData(null);
    setStudentData(null);
    setCerts([]);
  }

  async function runAiPreview(nextForm) {
    setAiLoading(true);
    try {
      const fd = new FormData();
      fd.append("title", nextForm.title || "");
      fd.append("organization", nextForm.organization || "");
      fd.append("description", nextForm.description || "");
      if (nextForm.file) fd.append("certificate", nextForm.file);
      const res = await apiFetch("/api/ai/analyze", { method: "POST", body: fd });
      setAiPreview(res);
      if (!nextForm.category && res.classification?.predicted_category) {
        setForm((prev) => ({ ...prev, category: res.classification.predicted_category }));
      }
    } catch (_) {
    } finally {
      setAiLoading(false);
    }
  }

  async function handleSubmitCert(e) {
    e.preventDefault();
    setSubmitting(true);
    try {
      const fd = new FormData();
      fd.append("title", form.title);
      fd.append("category", form.category);
      fd.append("organization", form.organization);
      fd.append("event_date", form.event_date);
      fd.append("level", form.level);
      fd.append("points", String(form.points));
      fd.append("description", form.description);
      if (aiPreview?.ocr_text) fd.append("ocr_text", aiPreview.ocr_text);
      if (form.file) fd.append("certificate", form.file);
      await apiFetch("/api/certificates", { method: "POST", body: fd });
      setShowUpload(false);
      setForm({
        title: "",
        category: "",
        organization: "",
        event_date: new Date().toISOString().slice(0, 10),
        level: "University",
        points: 25,
        description: "",
        file: null,
      });
      setAiPreview(null);
      await loadData();
    } catch (err) {
      alert(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleVerify(certId, status) {
    await apiFetch(`/api/certificates/${certId}/verify`, {
      method: "POST",
      body: JSON.stringify({ status, remarks }),
    });
    setSelectedCert(null);
    setRemarks("");
    await loadData();
  }

  async function openStudentProfile(studentId) {
    const res = await apiFetch(`/api/faculty/students/${studentId}`);
    setSelectedStudent(res);
  }

  async function handleDeleteStudent(studentId, name) {
    if (!window.confirm(`Remove student "${name}" and all their certificates?`)) return;
    await apiFetch(`/api/faculty/students/${studentId}`, { method: "DELETE" });
    await loadData();
  }

  if (!user) {
    return (
      <div className="auth-page">
        <div className="auth-hero">
          <div className="auth-badge">
            <Sparkles size={15} /> AI-Powered Campus Achievement Management
          </div>
          <h1>CampusAchieve AI</h1>
          <p>
            Collect, classify, verify and analyse student achievement certificates across Internship,
            Workshop, NSS, Sports and Nakshatra with real OCR, NLP, ML &amp; MongoDB.
          </p>
          <div className="auth-grid">
            <div className="auth-feat">
              <strong>Real OCR &amp; NLP</strong>
              <small>RapidOCR &amp; pypdf extract text, dates, PRN &amp; keywords automatically.</small>
            </div>
            <div className="auth-feat">
              <strong>ML Auto-Classification</strong>
              <small>TF-IDF + Logistic Regression classifies into all 5 categories.</small>
            </div>
            <div className="auth-feat">
              <strong>Duplicate Detection</strong>
              <small>Cosine similarity flags duplicate certificate submissions.</small>
            </div>
            <div className="auth-feat">
              <strong>Role-Based Security</strong>
              <small>Faculty/Admin access all records; students see only their own.</small>
            </div>
          </div>
        </div>

        <div className="auth-card">
          <div className="tabs">
            <button
              className={`tab-btn ${authTab === "login" ? "active" : ""}`}
              onClick={() => setAuthTab("login")}
            >
              Sign In
            </button>
            <button
              className={`tab-btn ${authTab === "register" ? "active" : ""}`}
              onClick={() => setAuthTab("register")}
            >
              Register
            </button>
          </div>

          {authTab === "login" ? (
            <form onSubmit={(e) => handleLogin(e)} style={{ display: "grid", gap: 12 }}>
              <label>
                Username, Email, PRN, or Faculty ID
                <input
                  value={loginForm.username}
                  onChange={(e) => setLoginForm({ ...loginForm, username: e.target.value })}
                  placeholder="Enter username, email, PRN, or Faculty ID"
                  required
                />
              </label>
              <label>
                Password
                <input
                  type="password"
                  value={loginForm.password}
                  onChange={(e) => setLoginForm({ ...loginForm, password: e.target.value })}
                  placeholder="Enter password"
                  required
                />
              </label>
              {authErr && (
                <div style={{ background: "#fee2e2", color: "#dc2626", padding: "9px 12px", borderRadius: 8, fontSize: "0.83rem", fontWeight: 600 }}>
                  {authErr}
                </div>
              )}
              <button className="btn btn-primary" type="submit">
                Sign In
              </button>
            </form>
          ) : (
            <form onSubmit={handleRegister} style={{ display: "grid", gap: 10 }}>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                <label>
                  Role
                  <select
                    value={regForm.role}
                    onChange={(e) => setRegForm({ ...regForm, role: e.target.value })}
                  >
                    <option value="student">Student</option>
                    <option value="faculty">Faculty</option>
                  </select>
                </label>
                <label>
                  Department
                  <select
                    value={regForm.department}
                    onChange={(e) => setRegForm({ ...regForm, department: e.target.value })}
                  >
                    <option value="AIML">AIML</option>
                    <option value="CSE">CSE</option>
                    <option value="IT">IT</option>
                    <option value="ENTC">ENTC</option>
                  </select>
                </label>
              </div>
              <label>
                Full Name
                <input
                  value={regForm.full_name}
                  onChange={(e) => setRegForm({ ...regForm, full_name: e.target.value })}
                  required
                />
              </label>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                <label>
                  Username
                  <input
                    value={regForm.username}
                    onChange={(e) => setRegForm({ ...regForm, username: e.target.value })}
                    required
                  />
                </label>
                <label>
                  {regForm.role === "faculty" ? "Faculty ID" : "PRN"}
                  <input
                    value={regForm.prn}
                    placeholder={regForm.role === "faculty" ? "e.g. FAC-101" : "e.g. 202401070172"}
                    onChange={(e) => setRegForm({ ...regForm, prn: e.target.value })}
                  />
                </label>
              </div>
              <label>
                Email
                <input
                  type="email"
                  value={regForm.email}
                  onChange={(e) => setRegForm({ ...regForm, email: e.target.value })}
                  required
                />
              </label>
              <label>
                Password
                <input
                  type="password"
                  value={regForm.password}
                  onChange={(e) => setRegForm({ ...regForm, password: e.target.value })}
                  required
                />
              </label>
              {authErr && (
                <div style={{ background: "#fee2e2", color: "#dc2626", padding: "9px 12px", borderRadius: 8, fontSize: "0.83rem", fontWeight: 600 }}>
                  {authErr}
                </div>
              )}
              <button className="btn btn-primary" type="submit">
                Create Account
              </button>
            </form>
          )}
        </div>
      </div>
    );
  }

  const isFaculty = user.role === "faculty" || user.role === "admin";

  return (
    <div className="layout">
      <aside className="sidebar">
        <div className="brand">
          <GraduationCap size={28} color="#93c5fd" />
          <div>
            <strong>CampusAchieve AI</strong>
            <small>{isFaculty ? "Faculty / Admin Portal" : "Student Portal"}</small>
          </div>
        </div>

        <div className="nav-list">
          <button
            className={`nav-btn ${tab === "dashboard" ? "active" : ""}`}
            onClick={() => setTab("dashboard")}
          >
            <BarChart3 size={18} /> {isFaculty ? "Faculty Dashboard" : "My Dashboard"}
          </button>
          <button
            className={`nav-btn ${tab === "certificates" ? "active" : ""}`}
            onClick={() => setTab("certificates")}
          >
            <Award size={18} /> {isFaculty ? "All Certificates" : "My Certificates"}
          </button>
          {isFaculty && (
            <>
              <button
                className={`nav-btn ${tab === "students" ? "active" : ""}`}
                onClick={() => setTab("students")}
              >
                <Users size={18} /> Student Profiles
              </button>
              <button
                className={`nav-btn ${tab === "ai" ? "active" : ""}`}
                onClick={() => setTab("ai")}
              >
                <Sparkles size={18} /> AI Analytics (K-Means)
              </button>
            </>
          )}
        </div>

        <div style={{ borderTop: "1px solid rgba(255,255,255,0.1)", paddingTop: 14 }}>
          <div style={{ fontSize: "0.85rem", fontWeight: 600, color: "#fff" }}>{user.full_name}</div>
          <div style={{ fontSize: "0.75rem", color: "#93c5fd", marginBottom: 10 }}>
            {user.role.toUpperCase()} · {user.department} {user.prn ? `· ${user.role === "faculty" ? "Faculty ID" : "PRN"}: ${user.prn}` : ""}
          </div>
          <button className="btn btn-outline btn-sm" style={{ width: "100%" }} onClick={logout}>
            <LogOut size={15} /> Sign Out / Switch
          </button>
        </div>
      </aside>

      <div className="main-wrap">
        <header className="topbar">
          <h2>
            {tab === "dashboard" && (isFaculty ? "Faculty Analytics & Verification Dashboard" : "Student Achievement Portal")}
            {tab === "certificates" && (isFaculty ? "Campus Certificate Records" : "My Submitted Certificates")}
            {tab === "students" && "Student Profiles Directory"}
            {tab === "ai" && "AI-Based Achievement Analytics (K-Means)"}
          </h2>
          <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
            <button className="btn btn-primary btn-sm" onClick={() => setShowUpload(true)}>
              <PlusCircle size={16} /> Submit Certificate
            </button>
            {isFaculty && (
              <>
                <button
                  className="btn btn-outline btn-sm"
                  onClick={() => downloadReport("/api/faculty/export/excel", "campus_achievements.xlsx")}
                >
                  <FileSpreadsheet size={16} /> Export Excel
                </button>
                <button
                  className="btn btn-outline btn-sm"
                  onClick={() => downloadReport("/api/faculty/export/pdf", "campus_achievements.pdf")}
                >
                  <FileText size={16} /> Export PDF
                </button>
              </>
            )}
          </div>
        </header>

        <main className="content">
          {/* FACULTY DASHBOARD */}
          {isFaculty && tab === "dashboard" && facultyData && (
            <>
              <div className="kpi-grid">
                <div className="kpi-card">
                  <div className="kpi-label">Total Students</div>
                  <div className="kpi-val">{facultyData.kpis.total_students}</div>
                </div>
                <div className="kpi-card">
                  <div className="kpi-label">Students Submitted</div>
                  <div className="kpi-val" style={{ color: "#1e3a8a" }}>
                    {facultyData.kpis.submitted_students}
                  </div>
                </div>
                <div className="kpi-card">
                  <div className="kpi-label">Total Certificates</div>
                  <div className="kpi-val">{facultyData.kpis.total_certificates}</div>
                </div>
                <div className="kpi-card green">
                  <div className="kpi-label">Verified Certificates</div>
                  <div className="kpi-val" style={{ color: "#059669" }}>
                    {facultyData.kpis.verified_certificates}
                  </div>
                </div>
                <div className="kpi-card amber">
                  <div className="kpi-label">Pending Certificates</div>
                  <div className="kpi-val" style={{ color: "#d97706" }}>
                    {facultyData.kpis.pending_certificates}
                  </div>
                </div>
                <div className="kpi-card red">
                  <div className="kpi-label">Rejected Certificates</div>
                  <div className="kpi-val" style={{ color: "#dc2626" }}>
                    {facultyData.kpis.rejected_certificates}
                  </div>
                </div>
              </div>

              <div className="card">
                <div className="card-head">
                  <h3>
                    Students Who Submitted Certificates ({facultyData.kpis.submitted_students} of{" "}
                    {facultyData.kpis.total_students})
                  </h3>
                </div>
                <div className="table-wrap">
                  <table>
                    <thead>
                      <tr>
                        <th>Student Name</th>
                        <th>PRN</th>
                        <th>Department</th>
                        <th>Categories</th>
                        <th>Submitted</th>
                        <th>Verified</th>
                        <th>Pending</th>
                        <th>Rejected</th>
                        <th>Latest Date</th>
                        <th>Details</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(facultyData.submitted_student_details || []).map((s) => (
                        <tr key={s.id}>
                          <td><strong>{s.full_name}</strong></td>
                          <td>{s.prn}</td>
                          <td>{s.department}</td>
                          <td>
                            <div style={{ display: "flex", gap: 4, flexWrap: "wrap" }}>
                              {(s.categories || []).map((cat) => (
                                <span key={cat} className="badge badge-cat">{cat}</span>
                              ))}
                            </div>
                          </td>
                          <td><strong>{s.total_certificates}</strong></td>
                          <td style={{ color: "#059669", fontWeight: 700 }}>{s.verified_certificates}</td>
                          <td style={{ color: "#d97706", fontWeight: 700 }}>{s.pending_certificates}</td>
                          <td style={{ color: "#dc2626", fontWeight: 700 }}>{s.rejected_certificates}</td>
                          <td>{s.latest_submission}</td>
                          <td>
                            <button
                              className="btn btn-primary btn-sm"
                              onClick={() => openStudentProfile(s.id)}
                            >
                              View Details
                            </button>
                          </td>
                        </tr>
                      ))}
                      {(facultyData.submitted_student_details || []).length === 0 && (
                        <tr>
                          <td colSpan={10} style={{ textAlign: "center", color: "#64748b" }}>
                            No students have submitted certificates yet. Students or faculty can log in and click "Submit Certificate" to add records.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="charts-2">
                <div className="card">
                  <div className="card-head">
                    <h3>Category-Wise Certificates</h3>
                  </div>
                  <div style={{ height: 260 }}>
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={facultyData.category_stats}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                        <XAxis dataKey="category" />
                        <YAxis allowDecimals={false} />
                        <Tooltip />
                        <Bar dataKey="count" radius={[6, 6, 0, 0]}>
                          {facultyData.category_stats.map((_, idx) => (
                            <Cell key={idx} fill={CAT_COLORS[idx % CAT_COLORS.length]} />
                          ))}
                        </Bar>
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>

                <div className="card">
                  <div className="card-head">
                    <h3>Department-Wise Certificates</h3>
                  </div>
                  <div style={{ height: 260 }}>
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={facultyData.department_stats}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                        <XAxis dataKey="department" />
                        <YAxis allowDecimals={false} />
                        <Tooltip />
                        <Bar dataKey="certificates" name="Total" fill="#1e3a8a" radius={[6, 6, 0, 0]} />
                        <Bar dataKey="verified" name="Verified" fill="#059669" radius={[6, 6, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              </div>
            </>
          )}

          {/* STUDENT DASHBOARD */}
          {!isFaculty && tab === "dashboard" && studentData && (
            <>
              <div className="kpi-grid">
                <div className="kpi-card">
                  <div className="kpi-label">My Certificates</div>
                  <div className="kpi-val">{studentData.kpis.total}</div>
                </div>
                <div className="kpi-card green">
                  <div className="kpi-label">Verified</div>
                  <div className="kpi-val" style={{ color: "#059669" }}>{studentData.kpis.verified}</div>
                </div>
                <div className="kpi-card amber">
                  <div className="kpi-label">Pending</div>
                  <div className="kpi-val" style={{ color: "#d97706" }}>{studentData.kpis.pending}</div>
                </div>
                <div className="kpi-card red">
                  <div className="kpi-label">Rejected</div>
                  <div className="kpi-val" style={{ color: "#dc2626" }}>{studentData.kpis.rejected}</div>
                </div>
                <div className="kpi-card">
                  <div className="kpi-label">Achievement Points</div>
                  <div className="kpi-val">{studentData.kpis.points}</div>
                </div>
              </div>

              <div className="card">
                <div className="card-head">
                  <h3>My Certificates by Category</h3>
                </div>
                <div style={{ height: 240 }}>
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={studentData.category_stats}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                      <XAxis dataKey="category" />
                      <YAxis allowDecimals={false} />
                      <Tooltip />
                      <Bar dataKey="count" fill="#1e3a8a" radius={[6, 6, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </>
          )}

          {/* CERTIFICATES TABLE (Both Faculty & Student, scoped by RBAC) */}
          {(tab === "dashboard" || tab === "certificates") && (
            <div className="card">
              <div className="card-head">
                <h3>{isFaculty ? "Student Achievement Records" : "Personal Achievement History"}</h3>
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                  {isFaculty && (
                    <div style={{ position: "relative", minWidth: 220 }}>
                      <input
                        placeholder="Search by Name, PRN, or Faculty ID..."
                        value={filters.search}
                        onChange={(e) => setFilters({ ...filters, search: e.target.value })}
                      />
                    </div>
                  )}
                  <select
                    style={{ width: "auto" }}
                    value={filters.category}
                    onChange={(e) => setFilters({ ...filters, category: e.target.value })}
                  >
                    <option value="">All Categories</option>
                    {CATEGORIES.map((c) => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>
                  {isFaculty && (
                    <select
                      style={{ width: "auto" }}
                      value={filters.status}
                      onChange={(e) => setFilters({ ...filters, status: e.target.value })}
                    >
                      <option value="">All Status</option>
                      <option value="pending">Pending</option>
                      <option value="verified">Verified</option>
                      <option value="rejected">Rejected</option>
                    </select>
                  )}
                </div>
              </div>

              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      {isFaculty && <th>Name &amp; PRN / Faculty ID</th>}
                      <th>Certificate Title</th>
                      <th>Category</th>
                      <th>AI Prediction</th>
                      <th>Organizer</th>
                      <th>Date</th>
                      <th>Status</th>
                      <th>Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {certs.map((c) => (
                      <tr key={c.id}>
                        {isFaculty && (
                          <td>
                            <strong>{c.student_name}</strong>
                            <div style={{ fontSize: "0.76rem", color: "#64748b" }}>
                              {c.prn} · {c.department}
                            </div>
                          </td>
                        )}
                        <td>
                          <strong>{c.title}</strong>
                          {c.duplicate_warning && (
                            <div>
                              <span className="badge badge-dup">
                                Duplicate Risk ({Math.round((c.similarity_score || 0) * 100)}%)
                              </span>
                            </div>
                          )}
                        </td>
                        <td><span className="badge badge-cat">{c.category}</span></td>
                        <td style={{ fontSize: "0.8rem", color: "#1e3a8a" }}>
                          {c.predicted_category} ({Math.round((c.ml_confidence || 0) * 100)}%)
                        </td>
                        <td>{c.organization}</td>
                        <td>{c.event_date}</td>
                        <td><StatusBadge status={c.status} /></td>
                        <td>
                          <button
                            className="btn btn-outline btn-sm"
                            onClick={() => {
                              setSelectedCert(c);
                              setRemarks(c.remarks || "");
                            }}
                          >
                            <Eye size={14} /> {isFaculty ? "Review" : "View"}
                          </button>
                        </td>
                      </tr>
                    ))}
                    {certs.length === 0 && (
                      <tr>
                        <td colSpan={isFaculty ? 8 : 7} style={{ textAlign: "center", color: "#64748b" }}>
                          No certificate records found.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* STUDENT DIRECTORY (Faculty only) */}
          {isFaculty && tab === "students" && facultyData && (
            <div className="card">
              <div className="card-head"><h3>Individual Student Profiles</h3></div>
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Name</th>
                      <th>PRN</th>
                      <th>Department</th>
                      <th>Total Certificates</th>
                      <th>Verified</th>
                      <th>Points</th>
                      <th>Profile</th>
                    </tr>
                  </thead>
                  <tbody>
                    {facultyData.students.map((s) => (
                      <tr key={s.id}>
                        <td><strong>{s.full_name}</strong></td>
                        <td>{s.prn}</td>
                        <td>{s.department}</td>
                        <td>{s.total_certificates}</td>
                        <td>{s.verified_certificates}</td>
                        <td><strong>{s.total_points}</strong></td>
                        <td style={{ display: "flex", gap: 6 }}>
                          <button
                            className="btn btn-primary btn-sm"
                            onClick={() => openStudentProfile(s.id)}
                          >
                            View Profile
                          </button>
                          <button
                            className="btn btn-danger btn-sm"
                            onClick={() => handleDeleteStudent(s.id, s.full_name)}
                          >
                            Delete
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* AI ANALYTICS (Faculty only) */}
          {isFaculty && tab === "ai" && facultyData?.ai_analytics && (
            <>
              <div className="card" style={{ background: "linear-gradient(135deg, #0a1628 0%, #1e3a8a 100%)", color: "#fff" }}>
                <div className="card-head" style={{ marginBottom: 8 }}>
                  <div>
                    <h3 style={{ color: "#fff", margin: 0 }}>AIML Pipeline &amp; Model Architecture</h3>
                    <div style={{ fontSize: "0.82rem", color: "#bfdbfe", marginTop: 4 }}>
                      OCR (Tesseract / pypdf) → NLP (Entity &amp; Keyword Extraction) → Supervised ML (TF-IDF + Logistic Regression) → Cosine Similarity Duplicate Check → Unsupervised K-Means Clustering
                    </div>
                  </div>
                  <label style={{ color: "#fff", flexDirection: "row", alignItems: "center", gap: 8 }}>
                    <span>Clusters (K):</span>
                    <select
                      style={{ width: "auto" }}
                      value={clusterK}
                      onChange={(e) => setClusterK(Number(e.target.value))}
                    >
                      <option value={2}>2</option>
                      <option value={3}>3</option>
                      <option value={4}>4</option>
                    </select>
                  </label>
                </div>
              </div>

              <div className="kpi-grid">
                <div className="kpi-card">
                  <div className="kpi-label">K-Means Clusters</div>
                  <div className="kpi-val">{facultyData.ai_analytics.k}</div>
                </div>
                <div className="kpi-card green">
                  <div className="kpi-label">Silhouette Score</div>
                  <div className="kpi-val" style={{ color: "#059669" }}>
                    {facultyData.ai_analytics.silhouette_score}
                  </div>
                </div>
                <div className="kpi-card">
                  <div className="kpi-label">WCSS (Inertia)</div>
                  <div className="kpi-val">{facultyData.ai_analytics.wcss}</div>
                </div>
                <div className="kpi-card">
                  <div className="kpi-label">Duplicate Alerts</div>
                  <div className="kpi-val" style={{ color: "#dc2626" }}>
                    {facultyData.kpis.duplicate_alerts}
                  </div>
                </div>
              </div>

              <div className="charts-2">
                <div className="card">
                  <div className="card-head"><h3>K-Means Student Cluster Scatter Plot</h3></div>
                  <div style={{ height: 260 }}>
                    <ResponsiveContainer width="100%" height="100%">
                      <ScatterChart>
                        <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                        <XAxis type="number" dataKey="total_points" name="Points" />
                        <YAxis type="number" dataKey="category_diversity" name="Diversity" allowDecimals={false} />
                        <ZAxis range={[90, 90]} />
                        <Tooltip cursor={{ strokeDasharray: "3 3" }} />
                        <Legend />
                        {["High Achiever", "Consistent Performer", "Emerging Talent"].map((lbl, idx) => {
                          const pts = facultyData.ai_analytics.students.filter((s) => s.cluster_label === lbl);
                          if (!pts.length) return null;
                          const colors = ["#059669", "#1d4ed8", "#d97706"];
                          return <Scatter key={lbl} name={lbl} data={pts} fill={colors[idx]} />;
                        })}
                      </ScatterChart>
                    </ResponsiveContainer>
                  </div>
                </div>

                <div className="card">
                  <div className="card-head"><h3>AI Mentoring Recommendations</h3></div>
                  {(facultyData.ai_analytics.cluster_summary || []).map((c) => (
                    <div key={c.label} style={{ border: "1px solid #e2e8f0", borderRadius: 10, padding: 12, marginBottom: 10 }}>
                      <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 4 }}>
                        <span className="badge" style={{ background: c.color, color: "#fff" }}>{c.label}</span>
                        <strong style={{ fontSize: "0.84rem" }}>{c.count} students · Avg {c.avg_points} pts</strong>
                      </div>
                      <div style={{ fontSize: "0.82rem", color: "#475569" }}>{c.recommendation}</div>
                    </div>
                  ))}
                  {(facultyData.ai_analytics.cluster_summary || []).length === 0 && (
                    <div style={{ color: "#64748b", fontSize: "0.85rem" }}>
                      Add at least 3 students with certificates to view cluster recommendations.
                    </div>
                  )}
                </div>
              </div>

              {facultyData.model_comparison && (
                <div className="charts-2">
                  <div className="card">
                    <div className="card-head"><h3>Supervised ML Model Comparison (3-Fold CV Accuracy %)</h3></div>
                    <div style={{ height: 240 }}>
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={facultyData.model_comparison}>
                          <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                          <XAxis dataKey="model" />
                          <YAxis domain={[0, 100]} />
                          <Tooltip />
                          <Bar dataKey="cv_accuracy" name="CV Accuracy (%)" fill="#1e3a8a" radius={[6, 6, 0, 0]} />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  </div>
                  <div className="card">
                    <div className="card-head"><h3>Classifier Benchmarks</h3></div>
                    <div className="table-wrap">
                      <table>
                        <thead>
                          <tr>
                            <th>Algorithm</th>
                            <th>Feature Extraction</th>
                            <th>CV Accuracy</th>
                          </tr>
                        </thead>
                        <tbody>
                          {facultyData.model_comparison.map((m) => (
                            <tr key={m.model}>
                              <td><strong>{m.model}</strong></td>
                              <td>TF-IDF (1–2 n-grams)</td>
                              <td><span className="badge badge-verified">{m.cv_accuracy}%</span></td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              )}

              <div className="card">
                <div className="card-head"><h3>AI Student Achievement Segmentation</h3></div>
                <div className="table-wrap">
                  <table>
                    <thead>
                      <tr>
                        <th>Student</th>
                        <th>PRN</th>
                        <th>Dept</th>
                        <th>Verified</th>
                        <th>Diversity</th>
                        <th>Points</th>
                        <th>AI Cluster</th>
                      </tr>
                    </thead>
                    <tbody>
                      {facultyData.ai_analytics.students.map((s) => (
                        <tr key={s.id}>
                          <td><strong>{s.full_name}</strong></td>
                          <td>{s.prn}</td>
                          <td>{s.department}</td>
                          <td>{s.verified_certificates}</td>
                          <td>{s.category_diversity} / 6</td>
                          <td><strong>{s.total_points}</strong></td>
                          <td>
                            <span
                              className="badge"
                              style={{ background: s.cluster_color, color: "#fff" }}
                            >
                              {s.cluster_label}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          )}
        </main>
      </div>

      {/* UPLOAD CERTIFICATE MODAL (with Live OCR + ML Classification) */}
      {showUpload && (
        <div className="modal-bg" onClick={() => setShowUpload(false)}>
          <div className="modal-box" onClick={(e) => e.stopPropagation()}>
            <div className="card-head">
              <h3>Submit Achievement Certificate</h3>
              <button className="btn btn-outline btn-sm" onClick={() => setShowUpload(false)}>✕</button>
            </div>
            <form onSubmit={handleSubmitCert} style={{ display: "grid", gap: 12 }}>
              <label>
                Upload Certificate (PDF / JPG / PNG) — triggers real OCR &amp; AI Classification
                <input
                  type="file"
                  accept=".pdf,.png,.jpg,.jpeg,.webp"
                  onChange={(e) => {
                    const file = e.target.files?.[0] || null;
                    const next = { ...form, file };
                    setForm(next);
                    if (file) runAiPreview(next);
                  }}
                />
              </label>

              {aiLoading && <div className="ai-box">Running RapidOCR, NLP &amp; ML Classifier...</div>}
              {aiPreview && !aiLoading && (
                <div className="ai-box">
                  <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 4 }}>
                    <strong>AI Predicted Category: {aiPreview.classification?.predicted_category}</strong>
                    <span>Confidence: {Math.round((aiPreview.classification?.confidence || 0) * 100)}%</span>
                  </div>
                  {aiPreview.duplicate?.is_duplicate && (
                    <div style={{ color: "#dc2626", fontWeight: 700, marginBottom: 4 }}>
                      ⚠ Potential Duplicate Detected ({Math.round(aiPreview.duplicate.similarity_score * 100)}% match with "{aiPreview.duplicate.matched_title}")
                    </div>
                  )}
                  {aiPreview.ocr_text && (
                    <div style={{ fontSize: "0.78rem", color: "#334155" }}>
                      <strong>OCR Text:</strong> {aiPreview.ocr_text.slice(0, 180)}...
                    </div>
                  )}
                  {aiPreview.nlp?.keywords?.length > 0 && (
                    <div style={{ fontSize: "0.78rem", color: "#1e3a8a", marginTop: 4 }}>
                      <strong>NLP Keywords:</strong> {aiPreview.nlp.keywords.join(", ")}
                    </div>
                  )}
                  {aiPreview.classification?.model_predictions?.length > 0 && (
                    <div style={{ fontSize: "0.78rem", color: "#334155", marginTop: 6 }}>
                      <strong>Model Votes:</strong>{" "}
                      {aiPreview.classification.model_predictions
                        .map((m) => `${m.model}: ${m.prediction} (${Math.round(m.confidence * 100)}%)`)
                        .join(" · ")}
                    </div>
                  )}
                  {aiPreview.classification?.probabilities && (
                    <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 6 }}>
                      {Object.entries(aiPreview.classification.probabilities)
                        .sort((a, b) => b[1] - a[1])
                        .slice(0, 4)
                        .map(([cat, prob]) => (
                          <span key={cat} className="badge badge-cat">
                            {cat}: {Math.round(prob * 100)}%
                          </span>
                        ))}
                    </div>
                  )}
                </div>
              )}

              <label>
                Achievement Title
                <input
                  value={form.title}
                  onChange={(e) => setForm({ ...form, title: e.target.value })}
                  placeholder="e.g. Summer AI Internship / Nakshatra Tech Expo"
                  required
                />
              </label>

              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                <label>
                  Category (auto-filled by AI or select)
                  <select
                    value={form.category}
                    onChange={(e) => setForm({ ...form, category: e.target.value })}
                    required
                  >
                    <option value="">Select Category</option>
                    {CATEGORIES.map((c) => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>
                </label>
                <label>
                  Event Date
                  <input
                    type="date"
                    value={form.event_date}
                    onChange={(e) => setForm({ ...form, event_date: e.target.value })}
                    required
                  />
                </label>
              </div>

              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                <label>
                  Organizer / Company
                  <input
                    value={form.organization}
                    onChange={(e) => setForm({ ...form, organization: e.target.value })}
                    required
                  />
                </label>
                <label>
                  Level
                  <select
                    value={form.level}
                    onChange={(e) => setForm({ ...form, level: e.target.value })}
                  >
                    <option value="International">International</option>
                    <option value="National">National</option>
                    <option value="State">State</option>
                    <option value="University">University</option>
                    <option value="Department">Department</option>
                  </select>
                </label>
              </div>

              <label>
                Description
                <textarea
                  rows={2}
                  value={form.description}
                  onChange={(e) => setForm({ ...form, description: e.target.value })}
                />
              </label>

              <div style={{ display: "flex", justifyContent: "flex-end", gap: 10 }}>
                <button type="button" className="btn btn-outline" onClick={() => setShowUpload(false)}>
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary" disabled={submitting}>
                  <Upload size={15} /> {submitting ? "Submitting..." : "Submit Certificate"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* CERTIFICATE PREVIEW & VERIFICATION MODAL */}
      {selectedCert && (
        <div className="modal-bg" onClick={() => setSelectedCert(null)}>
          <div className="modal-box" onClick={(e) => e.stopPropagation()}>
            <div className="card-head">
              <h3>{selectedCert.title}</h3>
              <StatusBadge status={selectedCert.status} />
            </div>
            <p style={{ fontSize: "0.86rem", color: "#475569", marginTop: 0 }}>
              <strong>{selectedCert.student_name}</strong> ({selectedCert.owner_role === "faculty" ? "Faculty ID" : "PRN"}: {selectedCert.prn || "N/A"}) · {selectedCert.department} ·{" "}
              {selectedCert.organization} · {selectedCert.event_date}
            </p>

            <div className="ai-box" style={{ marginBottom: 12 }}>
              <div><strong>AI Classification:</strong> {selectedCert.predicted_category} ({Math.round((selectedCert.ml_confidence || 0) * 100)}% confidence)</div>
              <div><strong>NLP Keywords:</strong> {(selectedCert.nlp_keywords || []).join(", ") || "N/A"}</div>
              {selectedCert.ocr_text && (
                <div style={{ marginTop: 6 }}><strong>Extracted OCR Text:</strong> {selectedCert.ocr_text}</div>
              )}
              {selectedCert.duplicate_warning && (
                <div style={{ color: "#dc2626", fontWeight: 700, marginTop: 6 }}>
                  ⚠ Duplicate Alert: {Math.round((selectedCert.similarity_score || 0) * 100)}% similarity with "{selectedCert.matched_title}"
                </div>
              )}
            </div>

            {selectedCert.certificate_file && (
              <div style={{ marginBottom: 14 }}>
                {selectedCert.certificate_file.endsWith(".pdf") ? (
                  <a
                    className="btn btn-outline btn-sm"
                    href={`/uploads/${selectedCert.certificate_file}`}
                    target="_blank"
                    rel="noreferrer"
                  >
                    Open Uploaded PDF Certificate
                  </a>
                ) : (
                  <img
                    src={`/uploads/${selectedCert.certificate_file}`}
                    alt="Certificate Preview"
                    style={{ maxWidth: "100%", borderRadius: 8, border: "1px solid #e2e8f0" }}
                  />
                )}
              </div>
            )}

            {selectedCert.remarks && (
              <p style={{ fontSize: "0.84rem" }}>
                <strong>Faculty Remarks:</strong> {selectedCert.remarks}
              </p>
            )}

            {isFaculty && (
              <div style={{ borderTop: "1px solid #e2e8f0", paddingTop: 12 }}>
                <label style={{ marginBottom: 10 }}>
                  Verification Remarks
                  <input
                    value={remarks}
                    onChange={(e) => setRemarks(e.target.value)}
                    placeholder="Add approval or rejection remarks..."
                  />
                </label>
                <div style={{ display: "flex", gap: 10, justifyContent: "flex-end" }}>
                  <button
                    className="btn btn-danger btn-sm"
                    onClick={() => handleVerify(selectedCert.id, "rejected")}
                  >
                    <XCircle size={15} /> Reject
                  </button>
                  <button
                    className="btn btn-success btn-sm"
                    onClick={() => handleVerify(selectedCert.id, "verified")}
                  >
                    <CheckCircle2 size={15} /> Approve
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* INDIVIDUAL STUDENT PROFILE MODAL */}
      {selectedStudent && (
        <div className="modal-bg" onClick={() => setSelectedStudent(null)}>
          <div className="modal-box" onClick={(e) => e.stopPropagation()}>
            <div className="card-head">
              <h3>{selectedStudent.student.full_name}</h3>
              <button className="btn btn-outline btn-sm" onClick={() => setSelectedStudent(null)}>✕</button>
            </div>
            <p style={{ fontSize: "0.86rem", color: "#475569", marginTop: 0 }}>
              PRN: <strong>{selectedStudent.student.prn}</strong> · Dept: <strong>{selectedStudent.student.department}</strong> · {selectedStudent.student.email}
            </p>
            {selectedStudent.certificates.map((c) => (
              <div key={c.id} style={{ border: "1px solid #e2e8f0", borderRadius: 10, padding: 12, marginBottom: 8 }}>
                <div style={{ display: "flex", justifyContent: "space-between" }}>
                  <strong>{c.title}</strong>
                  <StatusBadge status={c.status} />
                </div>
                <div style={{ fontSize: "0.8rem", color: "#64748b" }}>
                  {c.category} · {c.organization} · {c.event_date}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
