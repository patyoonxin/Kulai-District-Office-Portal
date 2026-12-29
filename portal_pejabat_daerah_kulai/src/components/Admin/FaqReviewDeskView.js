import React, { useState, useEffect, useCallback, useMemo } from "react";
import { Btn } from "./AdminUI";

const API = process.env.REACT_APP_API_URL || "http://127.0.0.1:8000/api";

const FONT_SANS = "'Plus Jakarta Sans', Inter, system-ui, sans-serif";
const FONT_MONO = "'IBM Plex Mono', ui-monospace, SFMono-Regular, monospace";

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

function formatDate(dateStr) {
  if (!dateStr) return "-";
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return "-";
  return d.toLocaleDateString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

function timeAgo(dateStr) {
  if (!dateStr) return "just now";
  const diffMin = Math.max(0, Math.floor((Date.now() - new Date(dateStr).getTime()) / 60000));
  if (diffMin < 1) return "just now";
  if (diffMin < 60) return `${diffMin}m ago`;
  const hrs = Math.floor(diffMin / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  return `${days}d ago`;
}

function toDateInputValue(dateStr) {
  if (!dateStr) return "";
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return "";
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(
    d.getDate()
  ).padStart(2, "0")}`;
}

// ── Modal: Staff Submit New FAQ / Propose Edit / Resubmit ─────
function StaffSubmitModal({ publishedFaqs, resubmitItem, onClose, onSubmitted }) {
  const isResubmit = !!resubmitItem;
  const [mode, setMode] = useState(
    resubmitItem?.submission_type === "edit" ? "edit" : "new"
  );
  const [targetFaqId, setTargetFaqId] = useState(resubmitItem?.faq_id || "");
  const [form, setForm] = useState({
    submitted_by_name: resubmitItem?.submitted_by_name || "Siti Aishah",
    category: resubmitItem?.category || "Licensing",
    question_eng: resubmitItem?.question_eng || "",
    answer_eng: resubmitItem?.answer_eng || "",
    question_malay: resubmitItem?.question_malay || "",
    answer_malay: resubmitItem?.answer_malay || "",
    keywords: resubmitItem?.keywords || "",
    expires_at: toDateInputValue(resubmitItem?.expires_at),
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const handleSelectExistingFaq = (faqIdStr) => {
    setTargetFaqId(faqIdStr);
    const found = publishedFaqs.find((f) => String(f.faq_id) === String(faqIdStr));
    if (found) {
      setForm((prev) => ({
        ...prev,
        category: found.category || "General",
        question_eng: found.question_eng || "",
        answer_eng: found.answer_eng || "",
        question_malay: found.question_malay || "",
        answer_malay: found.answer_malay || "",
        keywords: found.keywords || "",
        expires_at: toDateInputValue(found.expires_at),
      }));
    }
  };

  const handleSubmit = async () => {
    if (!form.question_eng.trim() || !form.answer_eng.trim()) {
      setError("Question (English) and Answer (English) are required.");
      return;
    }
    if (mode === "edit" && !targetFaqId && !isResubmit) {
      setError("Please select an existing published FAQ to propose an edit for.");
      return;
    }

    setSaving(true);
    setError("");
    try {
      const token = localStorage.getItem("authToken");
      const url = isResubmit
        ? `${API}/admin/faq/submissions/${resubmitItem.submission_id}`
        : `${API}/admin/faq/submissions`;
      const method = isResubmit ? "PUT" : "POST";

      const res = await fetch(url, {
        method,
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          ...form,
          faq_id: mode === "edit" && targetFaqId ? Number(targetFaqId) : null,
          expires_at: form.expires_at || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || "Unable to submit FAQ");

      onSubmitted(data.message || "Submitted for Admin review.");
    } catch (e) {
      setError(e.message);
    } finally {
      setSaving(false);
    }
  };

  const inputStyle = {
    width: "100%",
    padding: "8px 11px",
    fontSize: 12.5,
    border: "1px solid #eceae4",
    borderRadius: 8,
    outline: "none",
    background: "#f8f7f4",
    color: "#1a1a1a",
    boxSizing: "border-box",
    fontFamily: FONT_SANS,
  };

  const labelStyle = {
    fontSize: 11.5,
    fontWeight: 600,
    color: "#555450",
    display: "block",
    marginBottom: 4,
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
          width: 600,
          maxWidth: "100%",
          maxHeight: "90vh",
          overflowY: "auto",
          boxShadow: "0 16px 40px rgba(0,0,0,0.16)",
          fontFamily: FONT_SANS,
        }}
      >
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "flex-start",
            marginBottom: 14,
          }}
        >
          <div>
            <div
              style={{
                fontFamily: FONT_MONO,
                fontSize: 10,
                fontWeight: 600,
                color: "#534ab7",
                marginBottom: 2,
              }}
            >
              PDK STAFF SUBMISSION · PENDING ADMIN REVIEW
            </div>
            <h3 style={{ margin: 0, fontSize: 16, fontWeight: 700, color: "#1a1a1a" }}>
              {isResubmit ? "Edit & Resubmit FAQ" : "Submit FAQ Proposal (Staff)"}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            style={{
              border: "none",
              background: "#f8f7f4",
              width: 30,
              height: 30,
              borderRadius: 8,
              cursor: "pointer",
              fontSize: 18,
              color: "#555450",
            }}
          >
            ×
          </button>
        </div>

        {error && (
          <div
            style={{
              background: "#fcebeb",
              color: "#a32d2d",
              padding: "9px 12px",
              borderRadius: 8,
              fontSize: 12,
              marginBottom: 12,
            }}
          >
            {error}
          </div>
        )}

        {!isResubmit && (
          <div
            style={{
              display: "flex",
              gap: 8,
              background: "#f4f2ec",
              padding: 4,
              borderRadius: 8,
              marginBottom: 14,
            }}
          >
            {[
              { key: "new", label: "New FAQ Submission" },
              { key: "edit", label: "Propose Edit to Published FAQ" },
            ].map((tab) => (
              <button
                key={tab.key}
                type="button"
                onClick={() => setMode(tab.key)}
                style={{
                  flex: 1,
                  padding: "7px 10px",
                  borderRadius: 6,
                  border: "none",
                  fontSize: 12,
                  fontWeight: 600,
                  cursor: "pointer",
                  background: mode === tab.key ? "#ffffff" : "transparent",
                  color: mode === tab.key ? "#1a4fa0" : "#555450",
                }}
              >
                {tab.label}
              </button>
            ))}
          </div>
        )}

        {mode === "edit" && !isResubmit && (
          <div style={{ marginBottom: 12 }}>
            <label style={labelStyle}>Select Published FAQ to Edit *</label>
            <select
              value={targetFaqId}
              onChange={(e) => handleSelectExistingFaq(e.target.value)}
              style={inputStyle}
            >
              <option value="">-- Choose a published FAQ --</option>
              {publishedFaqs.map((f) => (
                <option key={f.faq_id} value={f.faq_id}>
                  #{f.faq_id} — {f.question_eng}
                </option>
              ))}
            </select>
            <div style={{ fontSize: 11, color: "#888780", marginTop: 4 }}>
              The current published version stays visible to citizens until an Admin approves your edit.
            </div>
          </div>
        )}

        <div
          style={{
            display: "grid",
            gridTemplateColumns: "1fr 1fr 1fr",
            gap: 10,
            marginBottom: 12,
          }}
        >
          <div>
            <label style={labelStyle}>Staff Name</label>
            <input
              value={form.submitted_by_name}
              onChange={(e) => setForm({ ...form, submitted_by_name: e.target.value })}
              style={inputStyle}
            />
          </div>
          <div>
            <label style={labelStyle}>Category</label>
            <select
              value={form.category}
              onChange={(e) => setForm({ ...form, category: e.target.value })}
              style={inputStyle}
            >
              {["Licensing", "Welfare", "Complaints", "Waste", "Infrastructure", "General"].map(
                (c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                )
              )}
            </select>
          </div>
          <div>
            <label style={labelStyle}>Expiry Date (Optional)</label>
            <input
              type="date"
              value={form.expires_at}
              onChange={(e) => setForm({ ...form, expires_at: e.target.value })}
              style={inputStyle}
            />
          </div>
        </div>

        <div style={{ marginBottom: 10 }}>
          <label style={labelStyle}>Question (English) *</label>
          <input
            value={form.question_eng}
            onChange={(e) => setForm({ ...form, question_eng: e.target.value })}
            style={inputStyle}
            placeholder="e.g. Small Business Trading License Renewal Steps"
          />
        </div>
        <div style={{ marginBottom: 10 }}>
          <label style={labelStyle}>Answer (English) *</label>
          <textarea
            rows={3}
            value={form.answer_eng}
            onChange={(e) => setForm({ ...form, answer_eng: e.target.value })}
            style={{ ...inputStyle, resize: "vertical" }}
            placeholder="Enter proposed answer in English..."
          />
        </div>
        <div style={{ marginBottom: 10 }}>
          <label style={labelStyle}>Question (Bahasa Melayu)</label>
          <input
            value={form.question_malay}
            onChange={(e) => setForm({ ...form, question_malay: e.target.value })}
            style={inputStyle}
          />
        </div>
        <div style={{ marginBottom: 10 }}>
          <label style={labelStyle}>Answer (Bahasa Melayu)</label>
          <textarea
            rows={2}
            value={form.answer_malay}
            onChange={(e) => setForm({ ...form, answer_malay: e.target.value })}
            style={{ ...inputStyle, resize: "vertical" }}
          />
        </div>
        <div style={{ marginBottom: 18 }}>
          <label style={labelStyle}>Keywords (comma separated)</label>
          <input
            value={form.keywords}
            onChange={(e) => setForm({ ...form, keywords: e.target.value })}
            style={inputStyle}
            placeholder="e.g. lesen, renewal, ssm, trading license"
          />
        </div>

        <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
          <Btn small onClick={onClose}>
            Cancel
          </Btn>
          <button
            type="button"
            disabled={saving}
            onClick={handleSubmit}
            style={{
              padding: "8px 16px",
              borderRadius: 8,
              border: "none",
              background: "#1a4fa0",
              color: "#fff",
              fontSize: 12,
              fontWeight: 600,
              cursor: saving ? "not-allowed" : "pointer",
            }}
          >
            {saving
              ? "Submitting..."
              : isResubmit
              ? "Resubmit for Review"
              : "Submit for Admin Review"}
          </button>
        </div>
      </div>
    </div>
  );
}

// ── Screen 4: Admin Review Desk & Staff Portal ────────────────
function FaqReviewDeskView({
  allFaqs = [],
  isStaff = false,
  initialSubmissionId = null,
  onBack,
  onDataChanged,
  onToast,
}) {
  const [submissions, setSubmissions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [selectedId, setSelectedId] = useState(initialSubmissionId);
  const [rejectionReason, setRejectionReason] = useState("");
  const [acting, setActing] = useState(false);
  const [error, setError] = useState("");

  // Staff submission / resubmit modal
  const [showStaffModal, setShowStaffModal] = useState(false);
  const [resubmitItem, setResubmitItem] = useState(null);

  const publishedFaqs = useMemo(
    () => allFaqs.filter((f) => f.status === "published"),
    [allFaqs]
  );

  const fetchSubmissions = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const token = localStorage.getItem("authToken");
      const res = await fetch(`${API}/admin/faq/submissions`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || "Unable to load review queue");
      const list = data.data || [];
      setSubmissions(list);

      const pendingList = list.filter((s) => s.status === "pending_review");
      setSelectedId((prev) => {
        if (prev && pendingList.some((p) => p.submission_id === prev)) return prev;
        return pendingList[0]?.submission_id ?? null;
      });
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchSubmissions();
  }, [fetchSubmissions]);

  const pendingQueue = useMemo(
    () => submissions.filter((s) => s.status === "pending_review"),
    [submissions]
  );

  const activeReview = useMemo(
    () => pendingQueue.find((s) => s.submission_id === selectedId) || pendingQueue[0] || null,
    [pendingQueue, selectedId]
  );

  const handleApprove = async () => {
    if (!activeReview) return;
    setActing(true);
    setError("");
    try {
      const token = localStorage.getItem("authToken");
      const res = await fetch(
        `${API}/admin/faq/submissions/${activeReview.submission_id}/approve`,
        {
          method: "POST",
          headers: {
            Accept: "application/json",
            Authorization: `Bearer ${token}`,
          },
        }
      );
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || "Unable to approve submission");

      setRejectionReason("");
      onToast && onToast(data.message || "Submission approved and published.");
      await fetchSubmissions();
      onDataChanged && onDataChanged();
    } catch (e) {
      setError(e.message);
    } finally {
      setActing(false);
    }
  };

  const handleReject = async () => {
    if (!activeReview) return;
    if (rejectionReason.trim().length < 5) {
      setError("Please provide a rejection reason (at least 5 characters) to send back to Staff.");
      return;
    }

    setActing(true);
    setError("");
    try {
      const token = localStorage.getItem("authToken");
      const res = await fetch(
        `${API}/admin/faq/submissions/${activeReview.submission_id}/reject`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Accept: "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ rejection_reason: rejectionReason.trim() }),
        }
      );
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || "Unable to reject submission");

      setRejectionReason("");
      onToast && onToast("Submission rejected and feedback sent back to Staff.");
      await fetchSubmissions();
      onDataChanged && onDataChanged();
    } catch (e) {
      setError(e.message);
    } finally {
      setActing(false);
    }
  };

  return (
    <div style={{ fontFamily: FONT_SANS, display: "flex", flexDirection: "column", gap: 18 }}>
      {/* ── Top Breadcrumb Bar ──────────────────────────────── */}
      <div
        style={{
          background: "#ffffff",
          border: "1px solid #eceae4",
          borderRadius: 12,
          padding: "12px 18px",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 12,
          flexWrap: "wrap",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
          <button
            type="button"
            onClick={onBack}
            style={{
              background: "#f8f7f4",
              border: "1px solid #eceae4",
              borderRadius: 8,
              padding: "6px 12px",
              fontSize: 12,
              fontWeight: 600,
              color: "#1a4fa0",
              cursor: "pointer",
            }}
          >
            ← Back to FAQs
          </button>
          <span style={{ fontSize: 12, color: "#888780" }}>
            Portal PDK › FAQs &amp; Knowledge Base ›{" "}
            <strong style={{ color: "#1a1a1a", fontWeight: 600 }}>Staff Review Queue</strong>
          </span>
        </div>

        <Pill bg="#e8f0fb" fg="#1a4fa0">
          {pendingQueue.length} Pending Review
        </Pill>
      </div>

      {error && (
        <div
          style={{
            background: "#fcebeb",
            border: "1px solid #f5c2c2",
            color: "#a32d2d",
            padding: "10px 14px",
            borderRadius: 10,
            fontSize: 12.5,
          }}
        >
          {error}
        </div>
      )}

      {/* ── Two-Column Screen 4 Layout ──────────────────────── */}
      <div
        style={{
          display: "flex",
          gap: 18,
          alignItems: "flex-start",
          flexWrap: "wrap",
        }}
      >
        {/* ── Left Column: Administrator Review Desk (Admin only) ─ */}
        {!isStaff && (
        <div
          style={{
            flex: "1.35 1 560px",
            minWidth: 0,
            background: "#ffffff",
            border: "1px solid #eceae4",
            borderRadius: 12,
            padding: "22px 24px",
            display: "flex",
            flexDirection: "column",
            gap: 14,
          }}
        >
          {/* Queue selector pills when > 1 pending */}
          {pendingQueue.length > 1 && (
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
              {pendingQueue.map((item, idx) => {
                const isSel = activeReview?.submission_id === item.submission_id;
                return (
                  <button
                    key={item.submission_id}
                    type="button"
                    onClick={() => {
                      setSelectedId(item.submission_id);
                      setRejectionReason("");
                      setError("");
                    }}
                    style={{
                      padding: "5px 10px",
                      borderRadius: 8,
                      border: isSel ? "1px solid #1a4fa0" : "1px solid #eceae4",
                      background: isSel ? "#e8f0fb" : "#f8f7f4",
                      color: isSel ? "#1a4fa0" : "#555450",
                      fontSize: 11.5,
                      fontWeight: 600,
                      cursor: "pointer",
                    }}
                  >
                    Queue #{idx + 1}: {item.submitted_by_name}
                  </button>
                );
              })}
            </div>
          )}

          {loading ? (
            <div style={{ textAlign: "center", padding: "48px 0", color: "#888780", fontSize: 13 }}>
              Loading review queue...
            </div>
          ) : !activeReview ? (
            <div
              style={{
                background: "#faf9f6",
                border: "1px dashed #eceae4",
                borderRadius: 10,
                padding: "42px 18px",
                textAlign: "center",
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                gap: 8,
              }}
            >
              <div
                style={{
                  fontFamily: FONT_MONO,
                  fontSize: 11,
                  fontWeight: 600,
                  color: "#3b6d11",
                }}
              >
                ADMINISTRATOR · REVIEW DESK
              </div>
              <div style={{ fontSize: 14.5, fontWeight: 700, color: "#1a1a1a" }}>
                All caught up — no pending staff submissions
              </div>
              <div style={{ fontSize: 12, color: "#888780", maxWidth: 420, lineHeight: 1.5 }}>
                Click <strong>+ Submit FAQ</strong> in the Staff View panel on the right to
                create a sample staff submission or propose an edit to a published FAQ.
              </div>
            </div>
          ) : (
            <>
              {/* Header */}
              <div
                style={{
                  display: "flex",
                  alignItems: "flex-start",
                  justifyContent: "space-between",
                  gap: 12,
                  flexWrap: "wrap",
                }}
              >
                <div>
                  <div
                    style={{
                      fontFamily: FONT_MONO,
                      fontSize: 11,
                      fontWeight: 600,
                      color: "#1a4fa0",
                      letterSpacing: "0.5px",
                      marginBottom: 4,
                    }}
                  >
                    ADMINISTRATOR · REVIEW DESK
                  </div>
                  <h2 style={{ margin: 0, fontSize: 16, fontWeight: 700, color: "#1a1a1a" }}>
                    {activeReview.question_eng}
                  </h2>
                </div>
                <Pill bg="#faeeda" fg="#854f0b">
                  Pending Review
                </Pill>
              </div>

              {/* Meta Pills Row */}
              <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                <Pill bg="#e8f0fb" fg="#1a4fa0">
                  {activeReview.submission_type === "edit"
                    ? "Edit to Published FAQ"
                    : "New FAQ Submission"}
                </Pill>
                <Pill
                  bg={
                    activeReview.semantic_status === "Clear" ? "#eaf3de" : "#faeeda"
                  }
                  fg={
                    activeReview.semantic_status === "Clear" ? "#3b6d11" : "#854f0b"
                  }
                >
                  Semantic Check: {activeReview.semantic_status || "Clear"}
                </Pill>
                <span style={{ fontSize: 11.5, color: "#888780" }}>
                  By {activeReview.submitted_by_name} (Staff) · {timeAgo(activeReview.updated_at)}
                </span>
              </div>

              {/* Side-by-Side Comparison Boxes */}
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))",
                  gap: 12,
                }}
              >
                <div
                  style={{
                    background: "#faf9f6",
                    border: "1px solid #eceae4",
                    borderRadius: 10,
                    padding: "12px 14px",
                    display: "flex",
                    flexDirection: "column",
                    gap: 6,
                  }}
                >
                  <div
                    style={{
                      fontFamily: FONT_MONO,
                      fontSize: 10,
                      fontWeight: 700,
                      color: "#888780",
                    }}
                  >
                    {activeReview.faq
                      ? "CURRENT LIVE · STAYS VISIBLE"
                      : "CURRENT LIVE · NEW ENTRY"}
                  </div>
                  <div style={{ fontSize: 12.5, color: "#555450", lineHeight: 1.5 }}>
                    {activeReview.faq
                      ? activeReview.faq.answer_eng
                      : "Not yet published. Citizens and the AI Chatbot will only see this entry after approval."}
                  </div>
                  {activeReview.faq?.answer_malay && (
                    <div
                      style={{
                        fontSize: 11.5,
                        color: "#888780",
                        borderTop: "1px solid #eceae4",
                        paddingTop: 6,
                        lineHeight: 1.45,
                      }}
                    >
                      <strong>BM:</strong> {activeReview.faq.answer_malay}
                    </div>
                  )}
                </div>

                <div
                  style={{
                    background: "#f3f8ff",
                    border: "1px solid #c8ddf5",
                    borderRadius: 10,
                    padding: "12px 14px",
                    display: "flex",
                    flexDirection: "column",
                    gap: 6,
                  }}
                >
                  <div
                    style={{
                      fontFamily: FONT_MONO,
                      fontSize: 10,
                      fontWeight: 700,
                      color: "#1a4fa0",
                    }}
                  >
                    PROPOSED STAFF {activeReview.submission_type === "edit" ? "EDIT" : "ENTRY"}
                  </div>
                  <div style={{ fontSize: 12.5, color: "#1a1a1a", lineHeight: 1.5 }}>
                    {activeReview.answer_eng}
                  </div>
                  {activeReview.answer_malay && (
                    <div
                      style={{
                        fontSize: 11.5,
                        color: "#555450",
                        borderTop: "1px solid #d7e6fa",
                        paddingTop: 6,
                        lineHeight: 1.45,
                      }}
                    >
                      <strong>BM:</strong> {activeReview.answer_malay}
                    </div>
                  )}
                </div>
              </div>

              {/* Rejection Reason Input */}
              <div>
                <label
                  style={{
                    display: "block",
                    fontSize: 11.5,
                    fontWeight: 600,
                    color: "#555450",
                    marginBottom: 6,
                  }}
                >
                  Rejection Reason (sent back to Staff if rejected)
                </label>
                <input
                  value={rejectionReason}
                  onChange={(e) => setRejectionReason(e.target.value)}
                  placeholder="e.g. Please confirm the RM50 fee revision with Finance Unit before republishing..."
                  style={{
                    width: "100%",
                    padding: "10px 13px",
                    fontSize: 12.5,
                    border: "1px solid #eceae4",
                    borderRadius: 8,
                    background: "#f8f7f4",
                    color: "#1a1a1a",
                    boxSizing: "border-box",
                    fontFamily: FONT_SANS,
                  }}
                />
              </div>

              {/* Action Buttons Row */}
              <div style={{ display: "flex", justifyContent: "flex-end", gap: 10, flexWrap: "wrap" }}>
                <button
                  type="button"
                  disabled={acting}
                  onClick={handleReject}
                  style={{
                    padding: "8px 15px",
                    borderRadius: 8,
                    border: "1px solid #f5c2c2",
                    background: "#fcebeb",
                    color: "#a32d2d",
                    fontSize: 12,
                    fontWeight: 600,
                    cursor: acting ? "not-allowed" : "pointer",
                  }}
                >
                  {acting ? "Processing..." : "Reject with Reason"}
                </button>

                <button
                  type="button"
                  disabled={acting}
                  onClick={handleApprove}
                  style={{
                    padding: "8px 16px",
                    borderRadius: 8,
                    border: "none",
                    background: "#1a4fa0",
                    color: "#ffffff",
                    fontSize: 12,
                    fontWeight: 600,
                    cursor: acting ? "not-allowed" : "pointer",
                  }}
                >
                  {acting ? "Publishing..." : "Approve & Publish"}
                </button>
              </div>
            </>
          )}
        </div>
        )}

        {/* ── Right Column: PDK Staff View · My FAQ Submissions ─ */}
        <div
          style={{
            flex: "1 1 400px",
            minWidth: 0,
            background: "#ffffff",
            border: "1px solid #eceae4",
            borderRadius: 12,
            padding: "20px 21px",
            display: "flex",
            flexDirection: "column",
            gap: 14,
          }}
        >
          {/* Staff Panel Header */}
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 10,
            }}
          >
            <div>
              <div
                style={{
                  fontFamily: FONT_MONO,
                  fontSize: 10.5,
                  fontWeight: 600,
                  color: "#534ab7",
                  letterSpacing: "0.5px",
                  marginBottom: 3,
                }}
              >
                PDK STAFF VIEW · SUBMISSIONS
              </div>
              <h2 style={{ margin: 0, fontSize: 16, fontWeight: 700, color: "#1a1a1a" }}>
                My FAQ Submissions
              </h2>
            </div>

            <button
              type="button"
              onClick={() => {
                setResubmitItem(null);
                setShowStaffModal(true);
              }}
              style={{
                padding: "8px 13px",
                borderRadius: 8,
                border: "none",
                background: "#1a4fa0",
                color: "#ffffff",
                fontSize: 12,
                fontWeight: 600,
                cursor: "pointer",
                whiteSpace: "nowrap",
              }}
            >
              + Submit FAQ
            </button>
          </div>

          {/* Governance Note Banner */}
          <div
            style={{
              background: "#f8f7f4",
              border: "1px solid #eceae4",
              borderRadius: 8,
              padding: "9px 12px",
              fontSize: 11.5,
              color: "#555450",
              lineHeight: 1.45,
            }}
          >
            Staff edits require Admin approval before publishing. User Management is restricted.
          </div>

          {/* Submission List */}
          {submissions.length === 0 ? (
            <div
              style={{
                background: "#faf9f6",
                border: "1px dashed #eceae4",
                borderRadius: 10,
                padding: "28px 14px",
                textAlign: "center",
                fontSize: 12,
                color: "#888780",
              }}
            >
              No staff submissions yet. Click <strong>+ Submit FAQ</strong> above to test the
              Staff → Admin review workflow.
            </div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              {submissions.map((sub) => {
                const isPending = sub.status === "pending_review";
                const isRejected = sub.status === "rejected";
                const isApproved = sub.status === "approved";

                return (
                  <div
                    key={sub.submission_id}
                    onClick={() => isPending && setSelectedId(sub.submission_id)}
                    style={{
                      background: "#faf9f6",
                      border:
                        isPending && activeReview?.submission_id === sub.submission_id
                          ? "1.2px solid #1a4fa0"
                          : "1px solid #eceae4",
                      borderRadius: 10,
                      padding: "13px 15px",
                      display: "flex",
                      flexDirection: "column",
                      gap: 7,
                      cursor: isPending ? "pointer" : "default",
                    }}
                  >
                    <div
                      style={{
                        display: "flex",
                        alignItems: "flex-start",
                        justifyContent: "space-between",
                        gap: 8,
                      }}
                    >
                      <div
                        style={{
                          fontSize: 13,
                          fontWeight: 600,
                          color: "#1a1a1a",
                          lineHeight: 1.35,
                        }}
                      >
                        {sub.question_eng}
                      </div>

                      {isPending && <Pill bg="#faeeda" fg="#854f0b">Pending Review</Pill>}
                      {isRejected && <Pill bg="#fcebeb" fg="#a32d2d">Rejected</Pill>}
                      {isApproved && <Pill bg="#eaf3de" fg="#3b6d11">Approved &amp; Live</Pill>}
                    </div>

                    <div style={{ fontSize: 11.5, color: "#888780" }}>
                      {isPending
                        ? `Submitted ${timeAgo(sub.updated_at)} by ${sub.submitted_by_name} · ${
                            sub.submission_type === "edit"
                              ? "Edit to published FAQ"
                              : "New submission"
                          }`
                        : isApproved
                        ? `Approved by ${sub.reviewed_by_name || "Admin Kulai"} · ${formatDate(
                            sub.reviewed_at
                          )}`
                        : `Reviewed by ${sub.reviewed_by_name || "Admin Kulai"} · ${formatDate(
                            sub.reviewed_at
                          )}`}
                    </div>

                    {/* Rejection Feedback Box + Edit & Resubmit */}
                    {isRejected && (
                      <div
                        style={{
                          background: "#fdf2f2",
                          border: "1px solid #f5c2c2",
                          borderRadius: 8,
                          padding: "10px 12px",
                          display: "flex",
                          flexDirection: "column",
                          gap: 8,
                          marginTop: 2,
                        }}
                      >
                        <div style={{ fontSize: 11.5, color: "#a32d2d", lineHeight: 1.45 }}>
                          <strong>Admin feedback:</strong> &ldquo;{sub.rejection_reason}&rdquo;
                        </div>
                        <div style={{ display: "flex", justifyContent: "flex-end" }}>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setResubmitItem(sub);
                              setShowStaffModal(true);
                            }}
                            style={{
                              padding: "6px 12px",
                              borderRadius: 7,
                              border: "none",
                              background: "#1a4fa0",
                              color: "#ffffff",
                              fontSize: 11.5,
                              fontWeight: 600,
                              cursor: "pointer",
                            }}
                          >
                            Edit &amp; Resubmit
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Staff Submission / Resubmit Modal */}
      {showStaffModal && (
        <StaffSubmitModal
          publishedFaqs={publishedFaqs}
          resubmitItem={resubmitItem}
          onClose={() => {
            setShowStaffModal(false);
            setResubmitItem(null);
          }}
          onSubmitted={(msg) => {
            setShowStaffModal(false);
            setResubmitItem(null);
            onToast && onToast(msg);
            fetchSubmissions();
            onDataChanged && onDataChanged();
          }}
        />
      )}
    </div>
  );
}

export default FaqReviewDeskView;
