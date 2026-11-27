import React, { useState, useEffect, useCallback, useMemo } from "react";
import { Btn } from "../../components/Admin/AdminUI";
import FaqVersionHistoryView from "../../components/Admin/FaqVersionHistoryView";
import FaqComposerView from "../../components/Admin/FaqComposerView";
import FaqReviewDeskView from "../../components/Admin/FaqReviewDeskView";

const API = process.env.REACT_APP_API_URL || "http://127.0.0.1:8000/api";

const FONT_SANS = "'Plus Jakarta Sans', Inter, system-ui, sans-serif";
const FONT_MONO = "'IBM Plex Mono', ui-monospace, SFMono-Regular, monospace";

const CATEGORY_STYLE = {
  Welfare: { bg: "#eeedfe", fg: "#534ab7" },
  Licensing: { bg: "#faeeda", fg: "#854f0b" },
  Complaints: { bg: "#e8f0fb", fg: "#1a4fa0" },
  Waste: { bg: "#e8f0fb", fg: "#1a4fa0" },
  Infrastructure: { bg: "#e8f0fb", fg: "#1a4fa0" },
  General: { bg: "#f1efe8", fg: "#5f5e5a" },
};

// ── Inline SVG Icons ──────────────────────────────────────────
const SearchIcon = () => (
  <svg width="13" height="13" viewBox="0 0 16 16" fill="none">
    <circle cx="7" cy="7" r="5" stroke="#888780" strokeWidth="1.5" />
    <path d="M11 11l3 3" stroke="#888780" strokeWidth="1.5" strokeLinecap="round" />
  </svg>
);

const ClockIcon = () => (
  <svg width="13" height="13" viewBox="0 0 16 16" fill="none">
    <circle cx="8" cy="8" r="6" stroke="#1a4fa0" strokeWidth="1.4" />
    <path d="M8 4.8V8l2.2 1.4" stroke="#1a4fa0" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

const EditIcon = () => (
  <svg width="13" height="13" viewBox="0 0 16 16" fill="none">
    <path
      d="M11.2 2.3l2.5 2.5-8 8H3.2v-2.5l8-8z"
      stroke="#555450"
      strokeWidth="1.35"
      strokeLinejoin="round"
    />
  </svg>
);

const TrashIcon = () => (
  <svg width="13" height="13" viewBox="0 0 16 16" fill="none">
    <rect x="3.5" y="5" width="9" height="8.5" rx="1.2" stroke="#a32d2d" strokeWidth="1.35" />
    <path d="M6 5V3.2h4V5M2 5h12" stroke="#a32d2d" strokeWidth="1.35" strokeLinecap="round" />
  </svg>
);

const RestoreIcon = () => (
  <svg width="13" height="13" viewBox="0 0 16 16" fill="none">
    <path
      d="M3.5 8a4.5 4.5 0 1 0 1.2-3.1M3.5 2.8v2.6h2.6"
      stroke="#1a4fa0"
      strokeWidth="1.4"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

// ── Date Helpers ──────────────────────────────────────────────
function formatShortDate(dateStr) {
  if (!dateStr) return "";
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleDateString("en-GB", { day: "2-digit", month: "short" });
}

function formatFullDate(dateStr) {
  if (!dateStr) return "";
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });
}

function toDateInputValue(dateStr) {
  if (!dateStr) return "";
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return "";
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}`;
}

function getDaysUntil(dateStr) {
  if (!dateStr) return null;
  const target = new Date(dateStr);
  if (Number.isNaN(target.getTime())) return null;
  const now = new Date();
  const diffMs = target.getTime() - now.getTime();
  return Math.ceil(diffMs / (1000 * 60 * 60 * 24));
}

function Pill({ bg, fg, children }) {
  return (
    <span
      style={{
        display: "inline-flex",
        alignItems: "center",
        padding: "3px 9px",
        borderRadius: 12,
        background: bg,
        color: fg,
        fontSize: 11,
        fontWeight: 600,
        lineHeight: 1.2,
        whiteSpace: "nowrap",
      }}
    >
      {children}
    </span>
  );
}

function getStatusPill(faq, isBin) {
  if (isBin) {
    return <Pill bg="#fcebeb" fg="#a32d2d">In Recycle Bin</Pill>;
  }
  if (faq.status === "published") {
    return <Pill bg="#eaf3de" fg="#3b6d11">Published</Pill>;
  }
  if (faq.status === "pending_review") {
    return <Pill bg="#faeeda" fg="#854f0b">Pending Review</Pill>;
  }
  if (faq.auto_expired) {
    return <Pill bg="#fcebeb" fg="#a32d2d">Auto-Expired (Draft)</Pill>;
  }
  return <Pill bg="#f1efe8" fg="#5f5e5a">Draft</Pill>;
}

function getExpiryPill(faq) {
  if (!faq.expires_at) {
    return <Pill bg="#f1efe8" fg="#888780">No expiry</Pill>;
  }
  const daysLeft = getDaysUntil(faq.expires_at);
  if (daysLeft !== null && daysLeft <= 0) {
    return <Pill bg="#fcebeb" fg="#a32d2d">Expired {formatShortDate(faq.expires_at)}</Pill>;
  }
  if (daysLeft !== null && daysLeft <= 7) {
    return <Pill bg="#faeeda" fg="#854f0b">Expires in {daysLeft}d</Pill>;
  }
  return <Pill bg="#f1efe8" fg="#5f5e5a">Exp {formatShortDate(faq.expires_at)}</Pill>;
}

// ── Modal: Quick Extend Expiry Date ───────────────────────────
function ExtendExpiryModal({ faq, onClose, onSaved }) {
  const [newDate, setNewDate] = useState(toDateInputValue(faq?.expires_at));
  const [republish, setRepublish] = useState(faq?.status !== "published");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const handleSave = async () => {
    setSaving(true);
    setError("");
    try {
      const token = localStorage.getItem("authToken");
      const res = await fetch(`${API}/admin/faq/${faq.faq_id}/extend-expiry`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          expires_at: newDate || null,
          republish,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || "Unable to update expiry date");
      onSaved();
    } catch (e) {
      setError(e.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        background: "rgba(17, 24, 39, 0.45)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        zIndex: 9999,
        padding: 16,
      }}
    >
      <div
        style={{
          background: "#fff",
          borderRadius: 14,
          border: "1px solid #eceae4",
          padding: 24,
          width: 420,
          maxWidth: "100%",
          boxShadow: "0 16px 40px rgba(0,0,0,0.16)",
          fontFamily: FONT_SANS,
        }}
      >
        <div
          style={{
            fontFamily: FONT_MONO,
            fontSize: 10,
            fontWeight: 600,
            color: "#854f0b",
            marginBottom: 4,
          }}
        >
          EXTEND EXPIRY DATE
        </div>
        <h3 style={{ fontSize: 15, fontWeight: 700, margin: "0 0 8px", color: "#1a1a1a" }}>
          {faq.question_eng}
        </h3>
        <p style={{ fontSize: 12, color: "#888780", margin: "0 0 16px" }}>
          Set a new expiry date or clear it to keep this FAQ published indefinitely.
        </p>

        {error && (
          <div
            style={{
              background: "#fcebeb",
              color: "#a32d2d",
              padding: "8px 10px",
              borderRadius: 7,
              fontSize: 12,
              marginBottom: 12,
            }}
          >
            {error}
          </div>
        )}

        <label
          style={{
            fontSize: 11.5,
            fontWeight: 600,
            color: "#555450",
            display: "block",
            marginBottom: 6,
          }}
        >
          New Expiry Date
        </label>
        <input
          type="date"
          value={newDate}
          onChange={(e) => setNewDate(e.target.value)}
          style={{
            width: "100%",
            padding: "9px 11px",
            fontSize: 12.5,
            border: "1px solid #eceae4",
            borderRadius: 8,
            background: "#f8f7f4",
            boxSizing: "border-box",
            marginBottom: 12,
          }}
        />

        {faq.status !== "published" && (
          <label
            style={{
              display: "flex",
              alignItems: "center",
              gap: 8,
              fontSize: 12,
              color: "#555450",
              marginBottom: 16,
              cursor: "pointer",
            }}
          >
            <input
              type="checkbox"
              checked={republish}
              onChange={(e) => setRepublish(e.target.checked)}
            />
            Republish FAQ immediately after extending date
          </label>
        )}

        <div style={{ display: "flex", gap: 8, justifyContent: "flex-end", marginTop: 8 }}>
          <Btn small onClick={onClose}>
            Cancel
          </Btn>
          <button
            type="button"
            disabled={saving}
            onClick={handleSave}
            style={{
              padding: "7px 14px",
              fontSize: 12,
              fontWeight: 600,
              borderRadius: 8,
              border: "none",
              background: "#1a4fa0",
              color: "#fff",
              cursor: saving ? "not-allowed" : "pointer",
            }}
          >
            {saving ? "Updating..." : "Update Expiry"}
          </button>
        </div>
      </div>
    </div>
  );
}

// ── Modal: Soft Delete Confirm (Move to Recycle Bin) ──────────
function DeleteModal({ faq, onClose, onConfirm, deleting }) {
  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        background: "rgba(17, 24, 39, 0.45)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        zIndex: 9999,
        padding: 16,
      }}
    >
      <div
        style={{
          background: "#fff",
          borderRadius: 14,
          border: "1px solid #eceae4",
          padding: 26,
          width: 400,
          maxWidth: "100%",
          boxShadow: "0 16px 40px rgba(0,0,0,0.16)",
          fontFamily: FONT_SANS,
        }}
      >
        <h3 style={{ fontSize: 15.5, fontWeight: 700, margin: "0 0 8px", color: "#1a1a1a" }}>
          Move FAQ to Recycle Bin?
        </h3>
        <p style={{ fontSize: 12, color: "#888780", margin: "0 0 16px", lineHeight: 1.5 }}>
          This FAQ will be removed from the Citizen Portal and AI Chatbot, and moved to the
          Recycle Bin where an administrator can restore it later.
        </p>
        <div
          style={{
            background: "#faf9f6",
            border: "1px solid #eceae4",
            borderRadius: 8,
            padding: "10px 12px",
            fontSize: 12.5,
            fontWeight: 600,
            color: "#1a1a1a",
            marginBottom: 20,
          }}
        >
          {faq?.question_eng}
        </div>
        <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
          <Btn small onClick={onClose}>
            Cancel
          </Btn>
          <button
            type="button"
            onClick={onConfirm}
            disabled={deleting}
            style={{
              padding: "7px 16px",
              fontSize: 12,
              borderRadius: 8,
              border: "none",
              background: "#a32d2d",
              color: "#fff",
              cursor: deleting ? "not-allowed" : "pointer",
              fontWeight: 600,
              opacity: deleting ? 0.7 : 1,
            }}
          >
            {deleting ? "Moving..." : "Move to Bin"}
          </button>
        </div>
      </div>
    </div>
  );
}

// ── Main: AdminFAQ (Page 3 — Screen 1 Workspace) ──────────────
function AdminFAQ() {
  const storedUser = useMemo(() => {
    try {
      return JSON.parse(localStorage.getItem("user") || "{}");
    } catch {
      return {};
    }
  }, []);
  const isStaff = (storedUser?.role || "").toLowerCase() === "staff";
  const currentUserName = storedUser?.name || (isStaff ? "Staff Member" : "Admin Kulai");

  const [faqs, setFaqs] = useState([]);
  const [binFaqs, setBinFaqs] = useState([]);
  const [expiringSoon, setExpiringSoon] = useState([]);
  const [pendingSubmissions, setPendingSubmissions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [toast, setToast] = useState("");
  const [search, setSearch] = useState("");
  const [activeTab, setActiveTab] = useState("all"); // all | pending | expiring | bin
  const [stats, setStats] = useState({
    total: 0,
    published: 0,
    draft: 0,
    pending: 0,
    expiring: 0,
    bin: 0,
  });

  // Modals & Sub-views
  const [showAdd, setShowAdd] = useState(false);
  const [editFaq, setEditFaq] = useState(null);
  const [extendFaq, setExtendFaq] = useState(null);
  const [deleteFaq, setDeleteFaq] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [historyViewFaqId, setHistoryViewFaqId] = useState(null); // null = Workspace (Screen 1), number/'bin' = Screen 3
  const [reviewDeskState, setReviewDeskState] = useState(null); // null = closed, { submissionId } = Screen 4

  const showToast = (msg) => {
    setToast(msg);
    setTimeout(() => setToast(""), 3200);
  };

  // ── Fetch Active FAQs + Governance Metrics ────────────────
  const fetchFAQs = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const token = localStorage.getItem("authToken");
      const headers = { Authorization: `Bearer ${token}` };

      const [mainRes, binRes] = await Promise.all([
        fetch(`${API}/admin/faq`, { headers }),
        fetch(`${API}/admin/faq/bin`, { headers }),
      ]);

      const mainData = await mainRes.json();
      if (!mainRes.ok) {
        throw new Error(mainData.message || "Unable to retrieve FAQ list");
      }

      const list = mainData.data || [];
      setFaqs(list);
      setExpiringSoon(mainData.expiring_soon || []);
      setPendingSubmissions(mainData.pending_submissions || []);

      let trashedList = [];
      if (binRes.ok) {
        const binData = await binRes.json();
        trashedList = binData.data || [];
      }
      setBinFaqs(trashedList);

      setStats({
        total: mainData.total ?? list.length,
        published: mainData.published ?? list.filter((f) => f.status === "published").length,
        draft: mainData.draft ?? list.filter((f) => f.status === "draft").length,
        pending: mainData.pending ?? list.filter((f) => f.status === "pending_review").length,
        expiring: mainData.expiring ?? (mainData.expiring_soon || []).length,
        bin: mainData.bin ?? trashedList.length,
      });
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchFAQs();
  }, [fetchFAQs]);

  // ── Soft Delete FAQ ───────────────────────────────────────
  const handleDelete = async () => {
    setDeleting(true);
    try {
      const token = localStorage.getItem("authToken");
      const res = await fetch(`${API}/admin/faq/${deleteFaq.faq_id}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) throw new Error("Unable to move FAQ to recycle bin");
      setDeleteFaq(null);
      showToast("FAQ moved to Recycle Bin.");
      fetchFAQs();
    } catch (e) {
      setError(e.message);
    } finally {
      setDeleting(false);
    }
  };

  // ── Restore FAQ from Recycle Bin ──────────────────────────
  const handleRestore = async (faq) => {
    try {
      const token = localStorage.getItem("authToken");
      const res = await fetch(`${API}/admin/faq/${faq.faq_id}/restore`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) throw new Error("Unable to restore FAQ");
      showToast(`Restored "${faq.question_eng}" from Recycle Bin.`);
      fetchFAQs();
    } catch (e) {
      setError(e.message);
    }
  };

  // ── Pending & Expiry-related FAQs ─────────────────────────
  const pendingFaqs = useMemo(
    () =>
      pendingSubmissions.map((s) => ({
        faq_id: `sub-${s.submission_id}`,
        submission_id: s.submission_id,
        submission_type: s.submission_type,
        question_eng: s.question_eng,
        question_malay: s.question_malay,
        category: s.category || "General",
        status: "pending_review",
        expires_at: s.expires_at,
        version: s.faq ? (s.faq.version || 1) + 1 : 1,
        updated_by_name: s.submitted_by_name,
        updated_by_role: "Staff",
        is_submission: true,
      })),
    [pendingSubmissions]
  );

  const expiringTabFaqs = useMemo(() => {
    const soonIds = new Set(expiringSoon.map((f) => f.faq_id));
    const expiredOnes = faqs.filter((f) => {
      if (soonIds.has(f.faq_id)) return false;
      const days = getDaysUntil(f.expires_at);
      return f.auto_expired || (days !== null && days <= 0);
    });
    return [...expiringSoon, ...expiredOnes];
  }, [faqs, expiringSoon]);

  // ── Filtered list for current tab ─────────────────────────
  const displayedFaqs = useMemo(() => {
    let source = faqs;
    if (activeTab === "pending") {
      source = pendingFaqs;
    } else if (activeTab === "expiring") {
      source = expiringTabFaqs;
    } else if (activeTab === "bin") {
      source = binFaqs;
    }

    const q = search.trim().toLowerCase();
    if (!q) return source;

    return source.filter((f) => {
      return (
        (f.question_eng || "").toLowerCase().includes(q) ||
        (f.question_malay || "").toLowerCase().includes(q) ||
        (f.keywords || "").toLowerCase().includes(q) ||
        (f.category || "").toLowerCase().includes(q)
      );
    });
  }, [activeTab, faqs, pendingFaqs, expiringTabFaqs, binFaqs, search]);

  const pad2 = (n) => String(n || 0).padStart(2, "0");

  const tabs = [
    { key: "all", label: `All (${stats.total})` },
    { key: "pending", label: `Pending (${stats.pending})` },
    { key: "expiring", label: `Expiring (${expiringTabFaqs.length})` },
    { key: "bin", label: `Bin (${stats.bin})` },
  ];

  // ── Screen 2: FAQ Composer & Live Semantic Check ──────────
  if (showAdd || editFaq) {
    return (
      <div style={{ fontFamily: FONT_SANS, display: "flex", flexDirection: "column", gap: 14 }}>
        {toast && (
          <div
            style={{
              background: "#eaf3de",
              border: "1px solid #c3dfa0",
              color: "#3b6d11",
              padding: "10px 14px",
              borderRadius: 10,
              fontSize: 12.5,
              fontWeight: 600,
            }}
          >
            {toast}
          </div>
        )}
        <FaqComposerView
          faq={editFaq}
          isStaff={isStaff}
          currentUserName={currentUserName}
          totalExistingCount={stats.total}
          allFaqs={faqs}
          onBack={() => {
            setShowAdd(false);
            setEditFaq(null);
          }}
          onSaved={() => {
            setShowAdd(false);
            setEditFaq(null);
            fetchFAQs();
          }}
          onOpenExistingFaq={(targetFaq) => {
            setShowAdd(false);
            setEditFaq(targetFaq);
          }}
          onToast={showToast}
        />
      </div>
    );
  }

  // ── Screen 4: Admin Review Desk & Staff Portal ────────────
  if (reviewDeskState !== null) {
    return (
      <div style={{ fontFamily: FONT_SANS, display: "flex", flexDirection: "column", gap: 14 }}>
        {toast && (
          <div
            style={{
              background: "#eaf3de",
              border: "1px solid #c3dfa0",
              color: "#3b6d11",
              padding: "10px 14px",
              borderRadius: 10,
              fontSize: 12.5,
              fontWeight: 600,
            }}
          >
            {toast}
          </div>
        )}
        <FaqReviewDeskView
          allFaqs={faqs}
          isStaff={isStaff}
          initialSubmissionId={reviewDeskState.submissionId || null}
          onBack={() => setReviewDeskState(null)}
          onDataChanged={fetchFAQs}
          onToast={showToast}
        />
      </div>
    );
  }

  // ── Screen 3: Revision History & Recycle Bin View ─────────
  if (historyViewFaqId !== null) {
    return (
      <div style={{ fontFamily: FONT_SANS, display: "flex", flexDirection: "column", gap: 14 }}>
        {toast && (
          <div
            style={{
              background: "#eaf3de",
              border: "1px solid #c3dfa0",
              color: "#3b6d11",
              padding: "10px 14px",
              borderRadius: 10,
              fontSize: 12.5,
              fontWeight: 600,
            }}
          >
            {toast}
          </div>
        )}
        <FaqVersionHistoryView
          initialFaqId={typeof historyViewFaqId === "number" ? historyViewFaqId : faqs[0]?.faq_id}
          allFaqs={faqs}
          binFaqs={binFaqs}
          onBack={() => setHistoryViewFaqId(null)}
          onDataChanged={fetchFAQs}
          onToast={showToast}
        />
      </div>
    );
  }

  return (
    <div style={{ fontFamily: FONT_SANS, display: "flex", flexDirection: "column", gap: 18 }}>
      {/* ── Toast Notification ──────────────────────────────── */}
      {toast && (
        <div
          style={{
            background: "#eaf3de",
            border: "1px solid #c3dfa0",
            color: "#3b6d11",
            padding: "10px 14px",
            borderRadius: 10,
            fontSize: 12.5,
            fontWeight: 600,
          }}
        >
          {toast}
        </div>
      )}

      {/* ── Command Header (KBCommandHeader) ────────────────── */}
      <div
        style={{
          background: "#1a4fa0",
          borderRadius: 12,
          padding: "20px 24px",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 18,
          flexWrap: "wrap",
        }}
      >
        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          <div
            style={{
              fontFamily: FONT_MONO,
              fontSize: 11,
              fontWeight: 600,
              color: "#9fc2f0",
              letterSpacing: "0.66px",
            }}
          >
            KNOWLEDGE BASE &amp; GOVERNANCE
          </div>
          <h1
            style={{
              margin: 0,
              fontSize: 22,
              fontWeight: 700,
              color: "#ffffff",
              lineHeight: 1.2,
            }}
          >
            Official Kulai District Office FAQs
          </h1>
          <div style={{ fontSize: 12, color: "#d7e6fa", fontWeight: 400 }}>
            {stats.total} bilingual entries synced with Citizen Portal &amp; AI Chatbot ·
            Expiry guard &amp; version audit active
          </div>
        </div>

        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 20,
            flexWrap: "wrap",
          }}
        >
          {[
            { label: "Published", value: pad2(stats.published), tab: "all" },
            { label: "Pending", value: pad2(stats.pending), tab: "pending" },
            { label: "Expiring", value: pad2(expiringTabFaqs.length), tab: "expiring" },
            { label: "Bin", value: pad2(stats.bin), tab: "bin" },
          ].map((kpi) => (
            <button
              key={kpi.label}
              type="button"
              onClick={() => setActiveTab(kpi.tab)}
              style={{
                background: "transparent",
                border: "none",
                cursor: "pointer",
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                gap: 2,
                padding: "2px 4px",
              }}
            >
              <span
                style={{
                  fontFamily: FONT_MONO,
                  fontSize: 20,
                  fontWeight: 700,
                  color: "#ffffff",
                  lineHeight: 1.1,
                }}
              >
                {loading ? "--" : kpi.value}
              </span>
              <span style={{ fontSize: 11, fontWeight: 500, color: "#bdd6f6" }}>
                {kpi.label}
              </span>
            </button>
          ))}

          <button
            type="button"
            onClick={() => setShowAdd(true)}
            style={{
              background: "#ffffff",
              color: "#1a4fa0",
              border: "none",
              borderRadius: 8,
              padding: "9px 14px",
              fontSize: 12,
              fontWeight: 600,
              cursor: "pointer",
              whiteSpace: "nowrap",
              boxShadow: "0 1px 2px rgba(0,0,0,0.08)",
            }}
          >
            + New FAQ Entry
          </button>
        </div>
      </div>

      {/* ── Asymmetric Workspace ────────────────────────────── */}
      <div
        style={{
          display: "flex",
          gap: 18,
          alignItems: "flex-start",
          flexWrap: "wrap",
        }}
      >
        {/* ── Left Column: FAQ Registry Card ────────────────── */}
        <div
          style={{
            flex: "1 1 640px",
            minWidth: 0,
            background: "#ffffff",
            border: "1px solid #eceae4",
            borderRadius: 12,
            padding: "18px 20px",
            display: "flex",
            flexDirection: "column",
            gap: 14,
          }}
        >
          {/* Toolbar: Segmented Tabs + Search */}
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 12,
              flexWrap: "wrap",
            }}
          >
            <div
              style={{
                background: "#f4f2ec",
                padding: 4,
                borderRadius: 8,
                display: "inline-flex",
                gap: 4,
                flexWrap: "wrap",
              }}
            >
              {tabs.map((tab) => {
                const isActive = activeTab === tab.key;
                return (
                  <button
                    key={tab.key}
                    type="button"
                    onClick={() => setActiveTab(tab.key)}
                    style={{
                      padding: "6px 11px",
                      fontSize: 11.5,
                      borderRadius: 6,
                      border: "none",
                      background: isActive ? "#ffffff" : "transparent",
                      color: isActive ? "#1a4fa0" : "#555450",
                      fontWeight: isActive ? 600 : 500,
                      cursor: "pointer",
                      boxShadow: isActive ? "0 1px 2px rgba(0,0,0,0.05)" : "none",
                      transition: "all 0.12s",
                    }}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>

            <div
              style={{
                background: "#f8f7f4",
                border: "1px solid #eceae4",
                borderRadius: 8,
                height: 34,
                padding: "0 12px",
                display: "flex",
                alignItems: "center",
                gap: 8,
                width: 250,
                maxWidth: "100%",
              }}
            >
              <SearchIcon />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search question or keyword..."
                style={{
                  border: "none",
                  background: "transparent",
                  outline: "none",
                  fontSize: 12,
                  color: "#1a1a1a",
                  width: "100%",
                  fontFamily: FONT_SANS,
                }}
              />
            </div>
          </div>

          {error && (
            <div
              style={{
                background: "#fcebeb",
                color: "#a32d2d",
                padding: "9px 12px",
                borderRadius: 8,
                fontSize: 12,
              }}
            >
              {error}
            </div>
          )}

          {/* Stacked FAQ Cards */}
          {loading ? (
            <div style={{ textAlign: "center", padding: "44px 0", color: "#888780", fontSize: 13 }}>
              Loading knowledge base entries...
            </div>
          ) : displayedFaqs.length === 0 ? (
            <div
              style={{
                textAlign: "center",
                padding: "44px 16px",
                color: "#888780",
                fontSize: 12.5,
                background: "#faf9f6",
                border: "1px dashed #eceae4",
                borderRadius: 10,
              }}
            >
              {search
                ? "No matching FAQ found for your search."
                : activeTab === "bin"
                ? "Recycle Bin is empty."
                : activeTab === "expiring"
                ? "No published FAQs are expiring within the next 7 days."
                : activeTab === "pending"
                ? "No staff submissions awaiting review."
                : "No FAQ entries yet. Click '+ New FAQ Entry' to create one."}
            </div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              {displayedFaqs.map((faq) => {
                const catStyle = CATEGORY_STYLE[faq.category] || CATEGORY_STYLE.General;
                const isBin = activeTab === "bin";
                const actorLabel =
                  faq.updated_by_role === "System"
                    ? `${faq.updated_by_name || "System Scheduler"}`
                    : `${faq.updated_by_name || "Admin Kulai"} · ${
                        faq.updated_by_role || "Admin"
                      }`;

                return (
                  <div
                    key={faq.faq_id}
                    style={{
                      background: "#faf9f6",
                      border: "1px solid #eceae4",
                      borderRadius: 10,
                      padding: "13px 14px",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: 14,
                    }}
                  >
                    <div
                      style={{
                        display: "flex",
                        flexDirection: "column",
                        gap: 6,
                        minWidth: 0,
                        flex: 1,
                      }}
                    >
                      <div
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: 6,
                          flexWrap: "wrap",
                        }}
                      >
                        <Pill bg={catStyle.bg} fg={catStyle.fg}>
                          {faq.category || "General"}
                        </Pill>
                        {getStatusPill(faq, isBin)}
                        {getExpiryPill(faq)}
                        <span
                          style={{
                            fontFamily: FONT_MONO,
                            fontSize: 11,
                            fontWeight: 500,
                            color: "#888780",
                            marginLeft: 2,
                          }}
                        >
                          {actorLabel}
                        </span>
                      </div>

                      <div
                        style={{
                          fontSize: 13.5,
                          fontWeight: 600,
                          color: "#1a1a1a",
                          lineHeight: 1.35,
                        }}
                      >
                        {faq.question_eng}
                      </div>

                      {faq.question_malay && (
                        <div
                          style={{
                            fontSize: 12,
                            fontWeight: 400,
                            color: "#888780",
                            lineHeight: 1.35,
                          }}
                        >
                          {faq.question_malay}
                        </div>
                      )}
                    </div>

                    {/* Right Row Action Buttons */}
                    <div style={{ display: "flex", gap: 6, flexShrink: 0 }}>
                      {faq.is_submission ? (
                        <button
                          type="button"
                          onClick={() =>
                            setReviewDeskState({ submissionId: faq.submission_id })
                          }
                          style={{
                            padding: "6px 12px",
                            borderRadius: 7,
                            border: "none",
                            background: "#1a4fa0",
                            color: "#ffffff",
                            fontSize: 11.5,
                            fontWeight: 600,
                            cursor: "pointer",
                            whiteSpace: "nowrap",
                          }}
                        >
                          Review →
                        </button>
                      ) : isBin ? (
                        <button
                          type="button"
                          onClick={() => handleRestore(faq)}
                          style={{
                            display: "inline-flex",
                            alignItems: "center",
                            gap: 5,
                            padding: "6px 10px",
                            borderRadius: 7,
                            border: "1px solid #c8ddf5",
                            background: "#e8f0fb",
                            color: "#1a4fa0",
                            fontSize: 11.5,
                            fontWeight: 600,
                            cursor: "pointer",
                          }}
                        >
                          <RestoreIcon /> Restore
                        </button>
                      ) : (
                        <>
                          <button
                            type="button"
                            title="View Version History & Recycle Bin"
                            onClick={() => setHistoryViewFaqId(faq.faq_id)}
                            style={{
                              width: 30,
                              height: 30,
                              borderRadius: 7,
                              border: "1px solid #eceae4",
                              background: "#ffffff",
                              display: "flex",
                              alignItems: "center",
                              justifyContent: "center",
                              cursor: "pointer",
                            }}
                          >
                            <ClockIcon />
                          </button>
                          <button
                            type="button"
                            title="Edit FAQ"
                            onClick={() => setEditFaq(faq)}
                            style={{
                              width: 30,
                              height: 30,
                              borderRadius: 7,
                              border: "1px solid #eceae4",
                              background: "#ffffff",
                              display: "flex",
                              alignItems: "center",
                              justifyContent: "center",
                              cursor: "pointer",
                            }}
                          >
                            <EditIcon />
                          </button>
                          {!isStaff && (
                            <button
                              type="button"
                              title="Move to Recycle Bin"
                              onClick={() => setDeleteFaq(faq)}
                              style={{
                                width: 30,
                                height: 30,
                                borderRadius: 7,
                                border: "1px solid #eceae4",
                                background: "#ffffff",
                                display: "flex",
                                alignItems: "center",
                                justifyContent: "center",
                                cursor: "pointer",
                              }}
                            >
                              <TrashIcon />
                            </button>
                          )}
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* ── Right Column: Governance Rail ─────────────────── */}
        <div
          style={{
            flex: "0 0 360px",
            maxWidth: "100%",
            display: "flex",
            flexDirection: "column",
            gap: 16,
          }}
        >
          {/* Panel 1: Expiring Within 7 Days */}
          <div
            style={{
              background: "#ffffff",
              border: "1.2px solid #e6c79c",
              borderRadius: 12,
              padding: "16px 18px",
              display: "flex",
              flexDirection: "column",
              gap: 12,
            }}
          >
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 8,
              }}
            >
              <span style={{ fontSize: 13.5, fontWeight: 700, color: "#854f0b" }}>
                Expiring Within 7 Days
              </span>
              <Pill bg="#faeeda" fg="#854f0b">
                {expiringSoon.length} {expiringSoon.length === 1 ? "alert" : "alerts"}
              </Pill>
            </div>

            <p
              style={{
                margin: 0,
                fontSize: 11.5,
                lineHeight: 1.5,
                color: "#888780",
              }}
            >
              Auto-moves to Draft on expiry date so citizens &amp; chatbot never receive
              outdated deadlines.
            </p>

            {expiringSoon.length === 0 ? (
              <div
                style={{
                  background: "#fdf8f0",
                  borderRadius: 8,
                  padding: "12px",
                  fontSize: 12,
                  color: "#854f0b",
                }}
              >
                All published FAQs are up to date. No entries expire in the next 7 days.
              </div>
            ) : (
              expiringSoon.map((faq) => {
                const daysLeft = getDaysUntil(faq.expires_at);
                return (
                  <div
                    key={faq.faq_id}
                    style={{
                      background: "#fdf8f0",
                      borderRadius: 8,
                      padding: "10px 12px",
                      display: "flex",
                      flexDirection: "column",
                      gap: 6,
                    }}
                  >
                    <div
                      style={{
                        fontSize: 12.5,
                        fontWeight: 600,
                        color: "#1a1a1a",
                        lineHeight: 1.35,
                      }}
                    >
                      {faq.question_eng}
                    </div>
                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        gap: 8,
                      }}
                    >
                      <span
                        style={{
                          fontFamily: FONT_MONO,
                          fontSize: 11,
                          fontWeight: 600,
                          color: "#854f0b",
                        }}
                      >
                        {formatFullDate(faq.expires_at)} · {daysLeft}{" "}
                        {daysLeft === 1 ? "day" : "days"} left
                      </span>
                      <button
                        type="button"
                        onClick={() => setExtendFaq(faq)}
                        style={{
                          border: "none",
                          background: "transparent",
                          color: "#1a4fa0",
                          fontSize: 11.5,
                          fontWeight: 600,
                          cursor: "pointer",
                          padding: 0,
                          whiteSpace: "nowrap",
                        }}
                      >
                        Extend date →
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {/* Panel 2: Awaiting Admin Review */}
          <div
            style={{
              background: "#ffffff",
              border: "1px solid #eceae4",
              borderRadius: 12,
              padding: "16px 18px",
              display: "flex",
              flexDirection: "column",
              gap: 12,
            }}
          >
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 8,
              }}
            >
              <span style={{ fontSize: 13.5, fontWeight: 700, color: "#1a1a1a" }}>
                Awaiting Admin Review
              </span>
              <Pill bg="#e8f0fb" fg="#1a4fa0">
                {pendingFaqs.length} pending
              </Pill>
            </div>

            {pendingFaqs.length === 0 ? (
              <div
                style={{
                  background: "#f8f7f4",
                  borderRadius: 8,
                  padding: "12px",
                  fontSize: 12,
                  color: "#888780",
                  lineHeight: 1.45,
                }}
              >
                No pending staff submissions right now. Open the Review Desk to submit or
                review staff proposals.
              </div>
            ) : (
              pendingFaqs.slice(0, 3).map((faq) => (
                <div
                  key={faq.faq_id}
                  style={{
                    background: "#f8f7f4",
                    borderRadius: 8,
                    padding: "10px 12px",
                    display: "flex",
                    flexDirection: "column",
                    gap: 4,
                  }}
                >
                  <div
                    style={{
                      fontSize: 12.5,
                      fontWeight: 600,
                      color: "#1a1a1a",
                      lineHeight: 1.35,
                    }}
                  >
                    {faq.question_eng}
                  </div>
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: 8,
                    }}
                  >
                    <span style={{ fontSize: 11, color: "#888780" }}>
                      {faq.updated_by_name || "Staff"} · Staff ·{" "}
                      {faq.submission_type === "edit" ? "Edit to live" : "New submission"}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setReviewDeskState({ submissionId: faq.submission_id })
                      }
                      style={{
                        border: "none",
                        background: "transparent",
                        color: "#1a4fa0",
                        fontSize: 11.5,
                        fontWeight: 600,
                        cursor: "pointer",
                        padding: 0,
                      }}
                    >
                      Review →
                    </button>
                  </div>
                </div>
              ))
            )}

            <button
              type="button"
              onClick={() => setReviewDeskState({ submissionId: null })}
              style={{
                width: "100%",
                background: "#1a4fa0",
                color: "#ffffff",
                border: "none",
                borderRadius: 8,
                padding: "9px 14px",
                fontSize: 12,
                fontWeight: 600,
                cursor: "pointer",
              }}
            >
              Open Full Review Desk
            </button>
          </div>
        </div>
      </div>

      {/* ── Modals ──────────────────────────────────────────── */}
      {extendFaq && (
        <ExtendExpiryModal
          faq={extendFaq}
          onClose={() => setExtendFaq(null)}
          onSaved={() => {
            setExtendFaq(null);
            showToast("Expiry date updated.");
            fetchFAQs();
          }}
        />
      )}

      {deleteFaq && (
        <DeleteModal
          faq={deleteFaq}
          deleting={deleting}
          onClose={() => setDeleteFaq(null)}
          onConfirm={handleDelete}
        />
      )}
    </div>
  );
}

export default AdminFAQ;
