import React, { useState, useEffect, useCallback, useRef } from "react";
import { Btn } from "./AdminUI";

const API = process.env.REACT_APP_API_URL || "http://127.0.0.1:8000/api";

const FONT_SANS = "'Plus Jakarta Sans', Inter, system-ui, sans-serif";
const FONT_MONO = "'IBM Plex Mono', ui-monospace, SFMono-Regular, monospace";

function toDateInputValue(dateStr) {
  if (!dateStr) return "";
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return "";
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}`;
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

// ── Modal: Side-by-Side Conflict Comparison ───────────────────
function ConflictCompareModal({ conflict, draft, onClose, onOpenExisting }) {
  const existing = conflict?.existing_faq;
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
          width: 780,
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
            marginBottom: 16,
          }}
        >
          <div>
            <div
              style={{
                fontFamily: FONT_MONO,
                fontSize: 10.5,
                fontWeight: 600,
                color: "#a32d2d",
                marginBottom: 3,
              }}
            >
              CONFLICT COMPARISON · {conflict.conflict_type}
            </div>
            <h3 style={{ margin: 0, fontSize: 16, fontWeight: 700, color: "#1a1a1a" }}>
              Existing FAQ #{conflict.faq_id} vs Your Current Draft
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

        <div
          style={{
            background: "#fcebeb",
            border: "1px solid #f5c2c2",
            borderRadius: 9,
            padding: "10px 14px",
            fontSize: 12,
            color: "#a32d2d",
            marginBottom: 16,
          }}
        >
          <strong>Mismatch detected:</strong> Published claims{" "}
          <em>"{conflict.published_claim}"</em> while your draft states{" "}
          <em>"{conflict.draft_claim}"</em>. {conflict.explanation}
        </div>

        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))",
            gap: 14,
            marginBottom: 18,
          }}
        >
          <div
            style={{
              background: "#faf9f6",
              border: "1px solid #eceae4",
              borderRadius: 10,
              padding: 14,
            }}
          >
            <div
              style={{
                fontFamily: FONT_MONO,
                fontSize: 10.5,
                fontWeight: 600,
                color: "#1a4fa0",
                marginBottom: 6,
              }}
            >
              EXISTING FAQ #{conflict.faq_id} ({(existing?.status || "published").toUpperCase()})
            </div>
            <div style={{ fontSize: 13, fontWeight: 600, color: "#1a1a1a", marginBottom: 8 }}>
              {existing?.question_eng}
            </div>
            <div style={{ fontSize: 12, color: "#555450", lineHeight: 1.5, marginBottom: 10 }}>
              {existing?.answer_eng}
            </div>
            {existing?.answer_malay && (
              <div
                style={{
                  fontSize: 11.5,
                  color: "#888780",
                  borderTop: "1px solid #eceae4",
                  paddingTop: 8,
                  lineHeight: 1.5,
                }}
              >
                <strong>BM:</strong> {existing.answer_malay}
              </div>
            )}
          </div>

          <div
            style={{
              background: "#fdf8f0",
              border: "1px solid #e6c79c",
              borderRadius: 10,
              padding: 14,
            }}
          >
            <div
              style={{
                fontFamily: FONT_MONO,
                fontSize: 10.5,
                fontWeight: 600,
                color: "#854f0b",
                marginBottom: 6,
              }}
            >
              YOUR CURRENT DRAFT
            </div>
            <div style={{ fontSize: 13, fontWeight: 600, color: "#1a1a1a", marginBottom: 8 }}>
              {draft.question_eng || "(No EN question yet)"}
            </div>
            <div style={{ fontSize: 12, color: "#555450", lineHeight: 1.5, marginBottom: 10 }}>
              {draft.answer_eng || "(No EN answer yet)"}
            </div>
            {draft.answer_malay && (
              <div
                style={{
                  fontSize: 11.5,
                  color: "#888780",
                  borderTop: "1px solid #f0dfc4",
                  paddingTop: 8,
                  lineHeight: 1.5,
                }}
              >
                <strong>BM:</strong> {draft.answer_malay}
              </div>
            )}
          </div>
        </div>

        <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
          <Btn small onClick={onClose}>
            Keep Editing Draft
          </Btn>
          <button
            type="button"
            onClick={() => onOpenExisting(conflict.faq_id)}
            style={{
              padding: "7px 14px",
              fontSize: 12,
              fontWeight: 600,
              borderRadius: 8,
              border: "none",
              background: "#1a4fa0",
              color: "#fff",
              cursor: "pointer",
            }}
          >
            Edit Existing FAQ #{conflict.faq_id} Instead →
          </button>
        </div>
      </div>
    </div>
  );
}

// ── Screen 2: FAQ Composer & Live Semantic Check ──────────────
function FaqComposerView({
  faq,
  isStaff = false,
  currentUserName = "Admin Kulai",
  totalExistingCount = 0,
  allFaqs = [],
  onBack,
  onSaved,
  onOpenExistingFaq,
  onToast,
}) {
  const isEdit = !!faq;
  const [form, setForm] = useState({
    question_eng: faq?.question_eng || "",
    answer_eng: faq?.answer_eng || "",
    question_malay: faq?.question_malay || "",
    answer_malay: faq?.answer_malay || "",
    category: faq?.category || "Welfare",
    status: faq?.status === "draft" ? "draft" : "published",
    expires_at: toDateInputValue(faq?.expires_at),
    change_summary: "",
  });

  // Interactive keyword chips
  const [keywordChips, setKeywordChips] = useState(() =>
    (faq?.keywords || "")
      .split(",")
      .map((k) => k.trim())
      .filter(Boolean)
  );
  const [keywordInput, setKeywordInput] = useState("");

  // Live semantic analysis state
  const [checking, setChecking] = useState(false);
  const [analysis, setAnalysis] = useState(null);
  const [mergingId, setMergingId] = useState(null);
  const [compareConflict, setCompareConflict] = useState(null);

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  // Re-initialize form when switching to edit another FAQ
  useEffect(() => {
    setForm({
      question_eng: faq?.question_eng || "",
      answer_eng: faq?.answer_eng || "",
      question_malay: faq?.question_malay || "",
      answer_malay: faq?.answer_malay || "",
      category: faq?.category || "Welfare",
      status: faq?.status === "draft" ? "draft" : "published",
      expires_at: toDateInputValue(faq?.expires_at),
      change_summary: "",
    });
    setKeywordChips(
      (faq?.keywords || "")
        .split(",")
        .map((k) => k.trim())
        .filter(Boolean)
    );
    setKeywordInput("");
    setAnalysis(null);
    setError("");
  }, [faq]);

  const keywordsString = keywordChips.join(", ");

  const addKeywordChip = (raw) => {
    const parts = raw
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    if (!parts.length) return;
    setKeywordChips((prev) => {
      const lower = new Set(prev.map((p) => p.toLowerCase()));
      const next = [...prev];
      parts.forEach((p) => {
        if (!lower.has(p.toLowerCase())) {
          next.push(p);
          lower.add(p.toLowerCase());
        }
      });
      return next;
    });
    setKeywordInput("");
  };

  const removeKeywordChip = (idx) => {
    setKeywordChips((prev) => prev.filter((_, i) => i !== idx));
  };

  // ── Live Semantic Check API Call ──────────────────────────
  const runSemanticCheck = useCallback(async (isManual = false) => {
    const hasInput =
      form.question_eng.trim().length >= 5 ||
      form.question_malay.trim().length >= 5 ||
      form.answer_eng.trim().length >= 10;

    if (!hasInput) {
      setAnalysis(null);
      if (isManual) {
        setError("Type at least 5 characters in Question (EN or BM) before running Semantic Check.");
      }
      return;
    }

    setChecking(true);
    if (isManual) setError("");
    try {
      const token = localStorage.getItem("authToken");
      const res = await fetch(`${API}/admin/faq/semantic-check`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          question_eng: form.question_eng,
          answer_eng: form.answer_eng,
          question_malay: form.question_malay,
          answer_malay: form.answer_malay,
          keywords: keywordsString,
          exclude_faq_id: faq?.faq_id || null,
        }),
      });
      const data = await res.json();
      if (res.ok) {
        setAnalysis(data);
      } else if (isManual) {
        setError(data.message || "Semantic check failed.");
      }
    } catch (e) {
      if (isManual) {
        setError(e.message || "Unable to reach semantic check endpoint.");
      }
    } finally {
      setChecking(false);
    }
  }, [
    form.question_eng,
    form.answer_eng,
    form.question_malay,
    form.answer_malay,
    keywordsString,
    faq?.faq_id,
  ]);

  // Debounced auto-check on typing
  const timerRef = useRef(null);
  useEffect(() => {
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => {
      runSemanticCheck();
    }, 650);
    return () => clearTimeout(timerRef.current);
  }, [runSemanticCheck]);

  // ── Propose / Execute Keyword Merge ───────────────────────
  const handleMergeKeywords = async (match) => {
    const proposed =
      match.suggested_keywords && match.suggested_keywords.length > 0
        ? match.suggested_keywords
        : keywordChips.length > 0
        ? keywordChips
        : [form.question_eng.trim()];

    setMergingId(match.faq_id);
    setError("");
    try {
      const token = localStorage.getItem("authToken");
      const res = await fetch(`${API}/admin/faq/${match.faq_id}/merge-keywords`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ keywords: proposed }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || "Unable to merge keywords");

      onToast && onToast(data.message || `Keywords merged into FAQ #${match.faq_id}.`);
      onSaved && onSaved();
    } catch (e) {
      setError(e.message);
    } finally {
      setMergingId(null);
    }
  };

  // ── Submit (Save as Draft OR Verify & Publish) ────────────
  const handleSubmit = async (overrideStatus) => {
    if (!form.question_eng.trim() || !form.answer_eng.trim()) {
      setError("Question (English) and Answer (English) are required.");
      return;
    }

    if (!isEdit && analysis?.is_blocked) {
      setError(
        "Saving is blocked because this FAQ duplicates an existing entry (>85%) or triggered a safety warning."
      );
      return;
    }

    // Include any pending text typed in keyword input
    let finalKeywords = keywordsString;
    if (keywordInput.trim()) {
      finalKeywords = finalKeywords
        ? `${finalKeywords}, ${keywordInput.trim()}`
        : keywordInput.trim();
    }

    setSaving(true);
    setError("");
    try {
      const token = localStorage.getItem("authToken");

      // Staff submissions always go to Admin Review Queue (never overwrite live FAQ directly)
      if (isStaff) {
        const res = await fetch(`${API}/admin/faq/submissions`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Accept: "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            ...form,
            faq_id: isEdit ? faq.faq_id : null,
            keywords: finalKeywords,
            expires_at: form.expires_at || null,
            submitted_by_name: currentUserName,
          }),
        });
        const data = await res.json();
        if (!res.ok) {
          if (data.analysis) setAnalysis(data.analysis);
          throw new Error(data.message || "Failed to submit FAQ for review");
        }
        onToast &&
          onToast(
            data.message ||
              "Submitted for Admin review. Current live FAQ remains visible until approved."
          );
        onSaved && onSaved();
        return;
      }

      const url = isEdit ? `${API}/admin/faq/${faq.faq_id}` : `${API}/admin/faq`;
      const method = isEdit ? "PUT" : "POST";

      const res = await fetch(url, {
        method,
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          ...form,
          status: overrideStatus || form.status,
          keywords: finalKeywords,
          expires_at: form.expires_at || null,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        if (data.analysis) setAnalysis(data.analysis);
        throw new Error(data.message || "Failed to save FAQ");
      }

      onToast && onToast(isEdit ? "FAQ entry updated." : "FAQ entry created.");
      onSaved && onSaved();
    } catch (e) {
      setError(e.message);
    } finally {
      setSaving(false);
    }
  };

  const handleOpenExisting = (targetId) => {
    setCompareConflict(null);
    const found = allFaqs.find((f) => f.faq_id === targetId);
    if (found && onOpenExistingFaq) {
      onOpenExistingFaq(found);
    }
  };

  const inputStyle = {
    width: "100%",
    padding: "9px 12px",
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
    marginBottom: 5,
  };

  const blocked = analysis?.blocked_matches || [];
  const similar = analysis?.similar_matches || [];
  const conflicts = analysis?.conflicts || [];
  const safety = analysis?.security_warnings || [];
  const issueCount = analysis?.issue_count || 0;
  const isBlocked = !isEdit && !!analysis?.is_blocked;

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
            <strong style={{ color: "#1a1a1a", fontWeight: 600 }}>
              {isEdit ? `Edit Entry #${faq.faq_id}` : "New Entry"}
            </strong>
          </span>
        </div>

        <button
          type="button"
          onClick={() => runSemanticCheck(true)}
          disabled={checking}
          style={{
            background: "#e8f0fb",
            border: "1px solid #c8ddf5",
            borderRadius: 8,
            padding: "6px 12px",
            fontSize: 11.5,
            fontWeight: 600,
            color: "#1a4fa0",
            cursor: checking ? "not-allowed" : "pointer",
          }}
        >
          {checking ? "Scanning KB..." : "↻ Run Semantic Check"}
        </button>
      </div>

      {/* ── Two-Column Screen 2 Split ───────────────────────── */}
      <div
        style={{
          display: "flex",
          gap: 18,
          alignItems: "flex-start",
          flexWrap: "wrap",
        }}
      >
        {/* ── Left Column: Bilingual Composer ───────────────── */}
        <div
          style={{
            flex: "1.5 1 600px",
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
          {/* Composer Header */}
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
              <h2 style={{ margin: 0, fontSize: 17, fontWeight: 700, color: "#1a1a1a" }}>
                {isEdit
                  ? `Edit Knowledge Base Entry (#${faq.faq_id})`
                  : "Create Knowledge Base Entry"}
              </h2>
              <div style={{ fontSize: 11.5, color: "#888780", marginTop: 3 }}>
                {isStaff
                  ? "Submitted as Pending Review (Staff) · Published only after Admin approval"
                  : "Saved directly as Published (Admin) · Recorded in Version History"}
              </div>
            </div>
            <Pill bg="#e8f0fb" fg="#1a4fa0">
              BM + EN Bilingual
            </Pill>
          </div>

          {error && (
            <div
              style={{
                background: "#fcebeb",
                border: "1px solid #f5c2c2",
                color: "#a32d2d",
                padding: "9px 12px",
                borderRadius: 8,
                fontSize: 12,
              }}
            >
              {error}
            </div>
          )}

          {/* 3-Column Metadata Row */}
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))",
              gap: 12,
            }}
          >
            <div>
              <label style={labelStyle}>Category</label>
              <select
                value={form.category}
                onChange={(e) => setForm({ ...form, category: e.target.value })}
                style={inputStyle}
              >
                {[
                  "Welfare",
                  "Licensing",
                  "Complaints",
                  "Waste",
                  "Infrastructure",
                  "General",
                ].map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label style={labelStyle}>Status</label>
              <select
                value={form.status}
                onChange={(e) => setForm({ ...form, status: e.target.value })}
                style={inputStyle}
              >
                <option value="published">Published (Admin)</option>
                <option value="draft">Draft</option>
              </select>
            </div>

            <div>
              <label style={labelStyle}>Optional Expiry Date</label>
              <input
                type="date"
                value={form.expires_at}
                onChange={(e) => setForm({ ...form, expires_at: e.target.value })}
                style={inputStyle}
              />
            </div>
          </div>

          {/* English Fields */}
          <div>
            <label style={labelStyle}>Question (English) *</label>
            <input
              value={form.question_eng}
              onChange={(e) => setForm({ ...form, question_eng: e.target.value })}
              style={inputStyle}
              placeholder="e.g. How to apply for Bantuan Kasih Johor Phase 3 cash aid?"
            />
          </div>

          <div>
            <label style={labelStyle}>Answer (English) *</label>
            <textarea
              value={form.answer_eng}
              onChange={(e) => setForm({ ...form, answer_eng: e.target.value })}
              rows={3}
              style={{ ...inputStyle, resize: "vertical", lineHeight: 1.5 }}
              placeholder="Enter official answer in English..."
            />
          </div>

          {/* Malay Fields */}
          <div>
            <label style={labelStyle}>Question (Bahasa Melayu)</label>
            <input
              value={form.question_malay}
              onChange={(e) => setForm({ ...form, question_malay: e.target.value })}
              style={inputStyle}
              placeholder="cth. Macam mana nak mohon bantuan tunai Bantuan Kasih Johor Fasa 3?"
            />
          </div>

          <div>
            <label style={labelStyle}>Answer (Bahasa Melayu)</label>
            <textarea
              value={form.answer_malay}
              onChange={(e) => setForm({ ...form, answer_malay: e.target.value })}
              rows={3}
              style={{ ...inputStyle, resize: "vertical", lineHeight: 1.5 }}
              placeholder="Masukkan jawapan rasmi dalam Bahasa Melayu..."
            />
          </div>

          {/* Interactive Search Keywords Chip Input */}
          <div>
            <label style={labelStyle}>Search Keywords (press Enter or comma to add)</label>
            <div
              style={{
                background: "#f8f7f4",
                border: "1px solid #eceae4",
                borderRadius: 8,
                padding: "7px 10px",
                display: "flex",
                flexWrap: "wrap",
                gap: 6,
                alignItems: "center",
              }}
            >
              {keywordChips.map((chip, idx) => (
                <span
                  key={`${chip}-${idx}`}
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 5,
                    background: "#e8f0fb",
                    color: "#1a4fa0",
                    padding: "3px 9px",
                    borderRadius: 12,
                    fontSize: 11.5,
                    fontWeight: 600,
                  }}
                >
                  {chip}
                  <button
                    type="button"
                    onClick={() => removeKeywordChip(idx)}
                    style={{
                      border: "none",
                      background: "transparent",
                      color: "#1a4fa0",
                      cursor: "pointer",
                      padding: 0,
                      fontSize: 13,
                      lineHeight: 1,
                    }}
                  >
                    ×
                  </button>
                </span>
              ))}
              <input
                value={keywordInput}
                onChange={(e) => setKeywordInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === ",") {
                    e.preventDefault();
                    addKeywordChip(keywordInput);
                  }
                }}
                onBlur={() => {
                  if (keywordInput.trim()) addKeywordChip(keywordInput);
                }}
                placeholder={keywordChips.length ? "Add another keyword..." : "e.g. bantuan kasih johor, bkj fasa 3"}
                style={{
                  border: "none",
                  background: "transparent",
                  outline: "none",
                  fontSize: 12,
                  color: "#1a1a1a",
                  flex: "1 1 140px",
                  minWidth: 120,
                  fontFamily: FONT_SANS,
                }}
              />
            </div>
          </div>

          {isEdit && (
            <div>
              <label style={labelStyle}>Revision Note (Optional — recorded in Version History)</label>
              <input
                value={form.change_summary}
                onChange={(e) => setForm({ ...form, change_summary: e.target.value })}
                style={inputStyle}
                placeholder="e.g. Extended closing date & clarified required documents"
              />
            </div>
          )}

          {/* Footer Bar */}
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 12,
              flexWrap: "wrap",
              paddingTop: 8,
              borderTop: "1px solid #f1efe8",
            }}
          >
            <span style={{ fontSize: 11.5, color: "#888780" }}>
              {checking
                ? "Scanning existing BM & EN FAQs..."
                : `Auto-checked against ${analysis?.checked_count ?? totalExistingCount} existing BM & EN FAQs`}
            </span>

            <div style={{ display: "flex", gap: 8 }}>
              {!isStaff && (
                <button
                  type="button"
                  disabled={saving || isBlocked}
                  onClick={() => handleSubmit("draft")}
                  style={{
                    padding: "8px 14px",
                    borderRadius: 8,
                    border: "1px solid #eceae4",
                    background: "#ffffff",
                    color: "#555450",
                    fontSize: 12,
                    fontWeight: 600,
                    cursor: saving || isBlocked ? "not-allowed" : "pointer",
                    opacity: saving || isBlocked ? 0.55 : 1,
                  }}
                >
                  Save as Draft
                </button>
              )}
              <button
                type="button"
                disabled={saving || isBlocked}
                onClick={() => handleSubmit(form.status === "draft" ? "published" : form.status)}
                style={{
                  padding: "8px 16px",
                  borderRadius: 8,
                  border: "none",
                  background: isBlocked ? "#9ca3af" : "#1a4fa0",
                  color: "#ffffff",
                  fontSize: 12,
                  fontWeight: 600,
                  cursor: saving || isBlocked ? "not-allowed" : "pointer",
                }}
              >
                {saving
                  ? "Submitting..."
                  : isBlocked
                  ? "Blocked (>85% Duplicate)"
                  : isStaff
                  ? "Submit for Admin Review"
                  : isEdit
                  ? "Save Revision"
                  : "Verify & Publish FAQ"}
              </button>
            </div>
          </div>
        </div>

        {/* ── Right Column: Semantic Guard Inspector ────────── */}
        <div
          style={{
            flex: "1 1 390px",
            minWidth: 0,
            background: "#ffffff",
            border: "1px solid #eceae4",
            borderRadius: 12,
            overflow: "hidden",
            display: "flex",
            flexDirection: "column",
          }}
        >
          {/* Inspector Header */}
          <div
            style={{
              background: "#faf9f6",
              borderBottom: "1px solid #eceae4",
              padding: "18px 20px",
            }}
          >
            <div
              style={{
                fontFamily: FONT_MONO,
                fontSize: 10.5,
                fontWeight: 600,
                color: "#1a4fa0",
                letterSpacing: "0.5px",
                marginBottom: 4,
              }}
            >
              SEMANTIC GUARD ·{" "}
              {analysis?.engine === "gemini_embeddings"
                ? "GEMINI EMBEDDINGS"
                : "BM + EN SEMANTIC ENGINE"}
            </div>
            <h3 style={{ margin: "0 0 4px", fontSize: 15.5, fontWeight: 700, color: "#1a1a1a" }}>
              Duplicate &amp; Conflict Analysis
            </h3>
            <div style={{ fontSize: 12, color: "#888780" }}>
              {checking
                ? "Comparing meaning across BM & EN entries..."
                : analysis
                ? issueCount > 0
                  ? `${issueCount} ${issueCount === 1 ? "issue" : "issues"} flagged across existing BM & EN entries`
                  : "No duplicates or answer conflicts detected"
                : "Start typing a question to run live semantic guard"}
            </div>
          </div>

          {/* Inspector Cards Body */}
          <div style={{ padding: "16px 18px", display: "flex", flexDirection: "column", gap: 14 }}>
            {/* Prompt Injection / Safety Warnings */}
            {safety.map((warn, idx) => (
              <div
                key={`sec-${idx}`}
                style={{
                  background: "#fdf2f2",
                  border: "1px solid #f5c2c2",
                  borderRadius: 10,
                  padding: "13px 15px",
                  display: "flex",
                  flexDirection: "column",
                  gap: 6,
                }}
              >
                <div
                  style={{
                    fontFamily: FONT_MONO,
                    fontSize: 11,
                    fontWeight: 700,
                    color: "#a32d2d",
                  }}
                >
                  SECURITY BLOCK · PROMPT INJECTION GUARD
                </div>
                <div style={{ fontSize: 12, color: "#555450", lineHeight: 1.45 }}>{warn}</div>
              </div>
            ))}

            {/* 1. BLOCKED (>85% Duplicate) */}
            {blocked.map((m) => (
              <div
                key={`blk-${m.faq_id}`}
                style={{
                  background: "#fdf2f2",
                  border: "1px solid #f5c2c2",
                  borderRadius: 10,
                  padding: "13px 15px",
                  display: "flex",
                  flexDirection: "column",
                  gap: 8,
                }}
              >
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <span
                    style={{
                      fontFamily: FONT_MONO,
                      fontSize: 11,
                      fontWeight: 700,
                      color: "#a32d2d",
                    }}
                  >
                    BLOCKED · &gt;85% DUPLICATE
                  </span>
                  <span
                    style={{
                      fontFamily: FONT_MONO,
                      fontSize: 13,
                      fontWeight: 700,
                      color: "#a32d2d",
                    }}
                  >
                    {m.similarity}%
                  </span>
                </div>

                {/* Progress Bar */}
                <div style={{ height: 6, background: "#f7d6d6", borderRadius: 4, overflow: "hidden" }}>
                  <div
                    style={{
                      width: `${m.similarity}%`,
                      height: "100%",
                      background: "#e24b4a",
                      borderRadius: 4,
                    }}
                  />
                </div>

                <div style={{ fontSize: 12.5, fontWeight: 600, color: "#1a1a1a", lineHeight: 1.35 }}>
                  Matches FAQ #{m.faq_id}: {m.question_eng}
                </div>
                <div style={{ fontSize: 11.5, color: "#555450", lineHeight: 1.45 }}>
                  Saving is blocked so citizens and the chatbot never receive duplicate entries.
                </div>

                <div>
                  <button
                    type="button"
                    onClick={() => handleOpenExisting(m.faq_id)}
                    style={{
                      border: "none",
                      background: "transparent",
                      color: "#a32d2d",
                      fontSize: 12,
                      fontWeight: 600,
                      cursor: "pointer",
                      padding: 0,
                    }}
                  >
                    Open existing FAQ #{m.faq_id} →
                  </button>
                </div>
              </div>
            ))}

            {/* 2. SIMILAR (70-85% Keyword Merge Suggestion) */}
            {similar.map((m) => {
              const kwPreview = (m.suggested_keywords || []).join(", ") || form.question_eng;
              return (
                <div
                  key={`sim-${m.faq_id}`}
                  style={{
                    background: "#fdf8f0",
                    border: "1px solid #e6c79c",
                    borderRadius: 10,
                    padding: "13px 15px",
                    display: "flex",
                    flexDirection: "column",
                    gap: 8,
                  }}
                >
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <span
                      style={{
                        fontFamily: FONT_MONO,
                        fontSize: 11,
                        fontWeight: 700,
                        color: "#854f0b",
                      }}
                    >
                      SIMILAR · 70–85% MERGE
                    </span>
                    <span
                      style={{
                        fontFamily: FONT_MONO,
                        fontSize: 13,
                        fontWeight: 700,
                        color: "#854f0b",
                      }}
                    >
                      {m.similarity}%
                    </span>
                  </div>

                  {/* Progress Bar */}
                  <div style={{ height: 6, background: "#f2e1c6", borderRadius: 4, overflow: "hidden" }}>
                    <div
                      style={{
                        width: `${m.similarity}%`,
                        height: "100%",
                        background: "#d97706",
                        borderRadius: 4,
                      }}
                    />
                  </div>

                  <div style={{ fontSize: 12.5, fontWeight: 600, color: "#1a1a1a", lineHeight: 1.35 }}>
                    Propose keyword merge into FAQ #{m.faq_id}
                  </div>
                  <div style={{ fontSize: 11.5, color: "#555450", lineHeight: 1.45 }}>
                    Append &ldquo;{kwPreview}&rdquo; as keywords to &ldquo;{m.question_eng}&rdquo;.
                    Merges into published FAQs require Admin approval.
                  </div>

                  <div>
                    <button
                      type="button"
                      disabled={mergingId === m.faq_id}
                      onClick={() => handleMergeKeywords(m)}
                      style={{
                        border: "none",
                        background: "transparent",
                        color: "#1a4fa0",
                        fontSize: 12,
                        fontWeight: 600,
                        cursor: mergingId === m.faq_id ? "not-allowed" : "pointer",
                        padding: 0,
                      }}
                    >
                      {mergingId === m.faq_id ? "Merging keywords..." : "Propose keyword merge →"}
                    </button>
                  </div>
                </div>
              );
            })}

            {/* 3. CONFLICT (Answer Mismatch) */}
            {conflicts.map((c, idx) => (
              <div
                key={`conf-${c.faq_id}-${idx}`}
                style={{
                  background: "#fcf2f6",
                  border: "1px solid #f0c2d2",
                  borderRadius: 10,
                  padding: "13px 15px",
                  display: "flex",
                  flexDirection: "column",
                  gap: 7,
                }}
              >
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <span
                    style={{
                      fontFamily: FONT_MONO,
                      fontSize: 11,
                      fontWeight: 700,
                      color: "#993556",
                    }}
                  >
                    CONFLICT · ANSWER MISMATCH
                  </span>
                  <Pill bg="#f7d9e4" fg="#993556">
                    {c.conflict_type}
                  </Pill>
                </div>

                <div style={{ fontSize: 12.5, fontWeight: 600, color: "#1a1a1a", lineHeight: 1.35 }}>
                  Published: {c.published_claim} vs Draft: {c.draft_claim}
                </div>
                <div style={{ fontSize: 11.5, color: "#555450", lineHeight: 1.45 }}>
                  {c.explanation}
                </div>

                <div>
                  <button
                    type="button"
                    onClick={() => setCompareConflict(c)}
                    style={{
                      border: "none",
                      background: "transparent",
                      color: "#993556",
                      fontSize: 12,
                      fontWeight: 600,
                      cursor: "pointer",
                      padding: 0,
                    }}
                  >
                    Compare side-by-side →
                  </button>
                </div>
              </div>
            ))}

            {/* 4. ALL CLEAR / INITIAL STATE */}
            {!checking && analysis && issueCount === 0 && (
              <div
                style={{
                  background: "#f3f9ec",
                  border: "1px solid #c3dfa0",
                  borderRadius: 10,
                  padding: "14px 16px",
                  display: "flex",
                  flexDirection: "column",
                  gap: 5,
                }}
              >
                <div
                  style={{
                    fontFamily: FONT_MONO,
                    fontSize: 11,
                    fontWeight: 700,
                    color: "#3b6d11",
                  }}
                >
                  ALL CLEAR · SAFE TO PUBLISH
                </div>
                <div style={{ fontSize: 12, color: "#3b6d11", lineHeight: 1.45 }}>
                  No duplicate questions (&gt;70%), conflicting answers, or prompt-injection
                  patterns were found across {analysis.checked_count} FAQs.
                </div>
              </div>
            )}

            {!checking && !analysis && (
              <div
                style={{
                  background: "#faf9f6",
                  border: "1px dashed #eceae4",
                  borderRadius: 10,
                  padding: "24px 16px",
                  textAlign: "center",
                  fontSize: 12,
                  color: "#888780",
                  lineHeight: 1.5,
                }}
              >
                Enter a question in English or Bahasa Melayu to automatically check for
                semantic duplicates (&gt;85% blocked, 70–85% merge suggestion) and
                contradicting answers.
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Side-by-Side Conflict Comparison Modal */}
      {compareConflict && (
        <ConflictCompareModal
          conflict={compareConflict}
          draft={form}
          onClose={() => setCompareConflict(null)}
          onOpenExisting={handleOpenExisting}
        />
      )}
    </div>
  );
}

export default FaqComposerView;
