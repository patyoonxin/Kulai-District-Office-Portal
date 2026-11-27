import React, { useState, useEffect, useCallback } from "react";
import { Btn } from "./AdminUI";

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

const ROLE_STYLE = {
  Admin: { bg: "#e8f0fb", fg: "#1a4fa0" },
  Staff: { bg: "#eeedfe", fg: "#534ab7" },
  System: { bg: "#faeeda", fg: "#854f0b" },
};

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

function formatDateTime(dateStr) {
  if (!dateStr) return "-";
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return "-";
  const datePart = d.toLocaleDateString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
  const timePart = d.toLocaleTimeString("en-GB", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
  return `${datePart} · ${timePart}`;
}

function formatDateOnly(dateStr) {
  if (!dateStr) return "-";
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return "-";
  return d.toLocaleDateString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

function truncate(str, max = 110) {
  if (!str) return "";
  return str.length > max ? str.slice(0, max) + "…" : str;
}

// ── Modal: Confirm Permanent Delete ───────────────────────────
function PermanentDeleteModal({ faq, deleting, onClose, onConfirm }) {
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
            color: "#a32d2d",
            marginBottom: 4,
          }}
        >
          PERMANENT DELETION
        </div>
        <h3 style={{ fontSize: 15.5, fontWeight: 700, margin: "0 0 8px", color: "#1a1a1a" }}>
          Delete this FAQ permanently?
        </h3>
        <p style={{ fontSize: 12, color: "#888780", margin: "0 0 14px", lineHeight: 1.5 }}>
          This will permanently remove the FAQ and all of its version history snapshots.
          This action cannot be undone.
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
            disabled={deleting}
            onClick={onConfirm}
            style={{
              padding: "7px 16px",
              fontSize: 12,
              fontWeight: 600,
              borderRadius: 8,
              border: "none",
              background: "#a32d2d",
              color: "#fff",
              cursor: deleting ? "not-allowed" : "pointer",
              opacity: deleting ? 0.7 : 1,
            }}
          >
            {deleting ? "Deleting..." : "Delete Permanently"}
          </button>
        </div>
      </div>
    </div>
  );
}

// ── Screen 3: Version Timeline & Recycle Bin ──────────────────
function FaqVersionHistoryView({
  initialFaqId,
  allFaqs = [],
  binFaqs = [],
  onBack,
  onDataChanged,
  onToast,
}) {
  const [selectedFaqId, setSelectedFaqId] = useState(
    initialFaqId || (allFaqs[0]?.faq_id ?? null)
  );
  const [faqDetail, setFaqDetail] = useState(null);
  const [versions, setVersions] = useState([]);
  const [loadingVersions, setLoadingVersions] = useState(false);
  const [restoringVersionId, setRestoringVersionId] = useState(null);
  const [restoringBinId, setRestoringBinId] = useState(null);
  const [forceDeleteTarget, setForceDeleteTarget] = useState(null);
  const [forceDeleting, setForceDeleting] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (initialFaqId) {
      setSelectedFaqId(initialFaqId);
    }
  }, [initialFaqId]);

  const fetchVersions = useCallback(async (faqId) => {
    if (!faqId) {
      setFaqDetail(null);
      setVersions([]);
      return;
    }
    setLoadingVersions(true);
    setError("");
    try {
      const token = localStorage.getItem("authToken");
      const res = await fetch(`${API}/admin/faq/${faqId}/versions`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || "Unable to load version history");
      setFaqDetail(data.faq || null);
      setVersions(data.versions || []);
    } catch (e) {
      setError(e.message);
    } finally {
      setLoadingVersions(false);
    }
  }, []);

  useEffect(() => {
    fetchVersions(selectedFaqId);
  }, [selectedFaqId, fetchVersions]);

  const handleRestoreVersion = async (version) => {
    if (!selectedFaqId) return;
    setRestoringVersionId(version.version_id);
    setError("");
    try {
      const token = localStorage.getItem("authToken");
      const res = await fetch(
        `${API}/admin/faq/${selectedFaqId}/versions/${version.version_id}/restore`,
        {
          method: "POST",
          headers: { Authorization: `Bearer ${token}` },
        }
      );
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || "Unable to restore version");

      setFaqDetail(data.data || faqDetail);
      setVersions(data.versions || []);
      onToast && onToast(data.message || `Restored v${version.version_number}.`);
      onDataChanged && onDataChanged();
    } catch (e) {
      setError(e.message);
    } finally {
      setRestoringVersionId(null);
    }
  };

  const handleRestoreBin = async (faq) => {
    setRestoringBinId(faq.faq_id);
    setError("");
    try {
      const token = localStorage.getItem("authToken");
      const res = await fetch(`${API}/admin/faq/${faq.faq_id}/restore`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || "Unable to restore FAQ");

      onToast && onToast(`Restored "${faq.question_eng}" from Recycle Bin.`);
      onDataChanged && onDataChanged();
    } catch (e) {
      setError(e.message);
    } finally {
      setRestoringBinId(null);
    }
  };

  const handleForceDelete = async () => {
    if (!forceDeleteTarget) return;
    setForceDeleting(true);
    setError("");
    try {
      const token = localStorage.getItem("authToken");
      const res = await fetch(`${API}/admin/faq/${forceDeleteTarget.faq_id}/force`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || "Unable to permanently delete FAQ");

      const deletedTitle = forceDeleteTarget.question_eng;
      setForceDeleteTarget(null);
      onToast && onToast(`Permanently deleted "${deletedTitle}".`);
      onDataChanged && onDataChanged();
    } catch (e) {
      setError(e.message);
    } finally {
      setForceDeleting(false);
    }
  };

  return (
    <div style={{ fontFamily: FONT_SANS, display: "flex", flexDirection: "column", gap: 18 }}>
      {/* ── Top Breadcrumb / Switcher Bar ───────────────────── */}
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
              Revision History &amp; Bin
            </strong>
          </span>
        </div>

        {allFaqs.length > 0 && (
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <span style={{ fontSize: 11.5, color: "#888780", fontWeight: 500 }}>
              Inspect FAQ:
            </span>
            <select
              value={selectedFaqId || ""}
              onChange={(e) => setSelectedFaqId(Number(e.target.value))}
              style={{
                background: "#f8f7f4",
                border: "1px solid #eceae4",
                borderRadius: 8,
                padding: "6px 10px",
                fontSize: 12,
                color: "#1a1a1a",
                maxWidth: 320,
                fontFamily: FONT_SANS,
              }}
            >
              {allFaqs.map((f) => (
                <option key={f.faq_id} value={f.faq_id}>
                  #{f.faq_id} — {truncate(f.question_eng, 55)}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      {error && (
        <div
          style={{
            background: "#fcebeb",
            color: "#a32d2d",
            padding: "10px 14px",
            borderRadius: 10,
            fontSize: 12.5,
          }}
        >
          {error}
        </div>
      )}

      {/* ── Two-Column Screen 3 Layout ──────────────────────── */}
      <div
        style={{
          display: "flex",
          gap: 18,
          alignItems: "flex-start",
          flexWrap: "wrap",
        }}
      >
        {/* ── Left Column: Revision Timeline ────────────────── */}
        <div
          style={{
            flex: "1.55 1 600px",
            minWidth: 0,
            background: "#ffffff",
            border: "1px solid #eceae4",
            borderRadius: 12,
            padding: "22px 24px",
            display: "flex",
            flexDirection: "column",
            gap: 18,
          }}
        >
          {/* Card Header */}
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
                REVISION TIMELINE{faqDetail ? ` · FAQ #${faqDetail.faq_id}` : ""}
              </div>
              <h2
                style={{
                  margin: 0,
                  fontSize: 16,
                  fontWeight: 700,
                  color: "#1a1a1a",
                  lineHeight: 1.35,
                }}
              >
                {faqDetail ? faqDetail.question_eng : "Select an FAQ to view revisions"}
              </h2>
            </div>

            <Pill bg="#e8f0fb" fg="#1a4fa0">
              {versions.length} Saved {versions.length === 1 ? "Version" : "Versions"}
            </Pill>
          </div>

          {/* Timeline Entries */}
          {loadingVersions ? (
            <div style={{ textAlign: "center", padding: "40px 0", color: "#888780", fontSize: 13 }}>
              Loading revision timeline...
            </div>
          ) : versions.length === 0 ? (
            <div
              style={{
                background: "#faf9f6",
                border: "1px dashed #eceae4",
                borderRadius: 10,
                padding: "36px 16px",
                textAlign: "center",
                fontSize: 12.5,
                color: "#888780",
              }}
            >
              No saved revisions found for this FAQ yet.
            </div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column" }}>
              {versions.map((ver, idx) => {
                const isLatest = idx === 0;
                const isLast = idx === versions.length - 1;
                const roleKey = ver.edited_by_role || "Admin";
                const roleStyle = ROLE_STYLE[roleKey] || ROLE_STYLE.Admin;
                const diffs = Array.isArray(ver.diff_entries) ? ver.diff_entries : [];

                return (
                  <div
                    key={ver.version_id}
                    style={{
                      display: "flex",
                      gap: 14,
                      alignItems: "stretch",
                      paddingBottom: isLast ? 0 : 16,
                    }}
                  >
                    {/* Left Vertical Rail */}
                    <div
                      style={{
                        width: 34,
                        flexShrink: 0,
                        display: "flex",
                        flexDirection: "column",
                        alignItems: "center",
                      }}
                    >
                      <div
                        style={{
                          width: 34,
                          height: 28,
                          borderRadius: 8,
                          background: isLatest ? "#1a4fa0" : "#f4f2ec",
                          color: isLatest ? "#ffffff" : "#555450",
                          fontFamily: FONT_MONO,
                          fontSize: 11.5,
                          fontWeight: 700,
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "center",
                          flexShrink: 0,
                        }}
                      >
                        v{ver.version_number}
                      </div>
                      {!isLast && (
                        <div
                          style={{
                            width: 2,
                            flex: 1,
                            minHeight: 28,
                            background: "#eceae4",
                            marginTop: 6,
                          }}
                        />
                      )}
                    </div>

                    {/* Right Revision Card */}
                    <div
                      style={{
                        flex: 1,
                        minWidth: 0,
                        background: "#faf9f6",
                        border: isLatest ? "1px solid #c8ddf5" : "1px solid #eceae4",
                        borderRadius: 10,
                        padding: "13px 15px",
                        display: "flex",
                        flexDirection: "column",
                        gap: 8,
                      }}
                    >
                      {/* Top Metadata Row */}
                      <div
                        style={{
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "space-between",
                          gap: 10,
                          flexWrap: "wrap",
                        }}
                      >
                        <div
                          style={{
                            display: "flex",
                            alignItems: "center",
                            gap: 8,
                            flexWrap: "wrap",
                          }}
                        >
                          <span style={{ fontSize: 12.5, fontWeight: 600, color: "#1a1a1a" }}>
                            {ver.edited_by_name || "Admin Kulai"}
                          </span>
                          <Pill bg={roleStyle.bg} fg={roleStyle.fg}>
                            {roleKey}
                          </Pill>
                          <span
                            style={{
                              fontFamily: FONT_MONO,
                              fontSize: 11,
                              color: "#888780",
                            }}
                          >
                            {formatDateTime(ver.created_at)}
                          </span>
                        </div>

                        {isLatest ? (
                          <Pill bg="#eaf3de" fg="#3b6d11">
                            Current Live
                          </Pill>
                        ) : (
                          <button
                            type="button"
                            disabled={restoringVersionId === ver.version_id}
                            onClick={() => handleRestoreVersion(ver)}
                            style={{
                              border: "none",
                              background: "transparent",
                              color: "#1a4fa0",
                              fontSize: 11.5,
                              fontWeight: 600,
                              cursor:
                                restoringVersionId === ver.version_id
                                  ? "not-allowed"
                                  : "pointer",
                              padding: 0,
                              whiteSpace: "nowrap",
                            }}
                          >
                            {restoringVersionId === ver.version_id
                              ? "Restoring..."
                              : `Restore v${ver.version_number} →`}
                          </button>
                        )}
                      </div>

                      {/* Change Summary */}
                      <div style={{ fontSize: 12.5, color: "#555450", lineHeight: 1.45 }}>
                        {ver.change_summary || "Saved FAQ revision."}
                      </div>

                      {/* Diff Block */}
                      {diffs.length > 0 && (
                        <div
                          style={{
                            background: "#ffffff",
                            border: "1px solid #eceae4",
                            borderRadius: 8,
                            padding: "9px 11px",
                            display: "flex",
                            flexDirection: "column",
                            gap: 6,
                            fontFamily: FONT_MONO,
                            fontSize: 11,
                            lineHeight: 1.45,
                          }}
                        >
                          {diffs.slice(0, 4).map((d, di) => (
                            <div key={di} style={{ display: "flex", flexDirection: "column", gap: 2 }}>
                              <div style={{ color: "#a32d2d", wordBreak: "break-word" }}>
                                - [{d.field}] {truncate(d.before, 130)}
                              </div>
                              <div style={{ color: "#3b6d11", wordBreak: "break-word" }}>
                                + [{d.field}] {truncate(d.after, 130)}
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* ── Right Column: Recycle Bin · Soft Delete ───────── */}
        <div
          style={{
            flex: "1 1 380px",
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
          {/* Header */}
          <div
            style={{
              display: "flex",
              alignItems: "flex-start",
              justifyContent: "space-between",
              gap: 10,
            }}
          >
            <div>
              <div
                style={{
                  fontFamily: FONT_MONO,
                  fontSize: 11,
                  fontWeight: 600,
                  color: "#a32d2d",
                  letterSpacing: "0.5px",
                  marginBottom: 3,
                }}
              >
                RECYCLE BIN · SOFT DELETE
              </div>
              <h2 style={{ margin: 0, fontSize: 16, fontWeight: 700, color: "#1a1a1a" }}>
                Archived FAQs
              </h2>
            </div>
            <Pill bg="#fcebeb" fg="#a32d2d">
              {binFaqs.length} Deleted
            </Pill>
          </div>

          <p style={{ margin: 0, fontSize: 12, color: "#888780", lineHeight: 1.5 }}>
            Deleted FAQs are immediately removed from the Public Portal and AI Chatbot, but
            remain restorable by Administrators.
          </p>

          {binFaqs.length === 0 ? (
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
              Recycle Bin is empty. Deleted FAQs will appear here.
            </div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              {binFaqs.map((faq) => {
                const catStyle = CATEGORY_STYLE[faq.category] || CATEGORY_STYLE.General;
                return (
                  <div
                    key={faq.faq_id}
                    style={{
                      background: "#faf9f6",
                      border: "1px solid #eceae4",
                      borderRadius: 10,
                      padding: "13px 15px",
                      display: "flex",
                      flexDirection: "column",
                      gap: 8,
                    }}
                  >
                    <div>
                      <Pill bg={catStyle.bg} fg={catStyle.fg}>
                        {faq.category || "General"}
                      </Pill>
                    </div>

                    <div
                      style={{
                        fontSize: 13,
                        fontWeight: 600,
                        color: "#1a1a1a",
                        lineHeight: 1.35,
                      }}
                    >
                      {faq.question_eng}
                    </div>

                    <div
                      style={{
                        fontFamily: FONT_MONO,
                        fontSize: 11,
                        color: "#888780",
                      }}
                    >
                      Deleted by {faq.deleted_by_name || "Admin Kulai"} ·{" "}
                      {formatDateOnly(faq.deleted_at)} · Prior:{" "}
                      {faq.prior_status || "Published"}
                    </div>

                    <div style={{ display: "flex", gap: 8, marginTop: 4, flexWrap: "wrap" }}>
                      <button
                        type="button"
                        disabled={restoringBinId === faq.faq_id}
                        onClick={() => handleRestoreBin(faq)}
                        style={{
                          padding: "7px 13px",
                          borderRadius: 7,
                          border: "none",
                          background: "#1a4fa0",
                          color: "#ffffff",
                          fontSize: 11.5,
                          fontWeight: 600,
                          cursor:
                            restoringBinId === faq.faq_id ? "not-allowed" : "pointer",
                          opacity: restoringBinId === faq.faq_id ? 0.7 : 1,
                        }}
                      >
                        {restoringBinId === faq.faq_id ? "Restoring..." : "Restore FAQ"}
                      </button>

                      <button
                        type="button"
                        onClick={() => setForceDeleteTarget(faq)}
                        style={{
                          padding: "7px 13px",
                          borderRadius: 7,
                          border: "1px solid #f5c2c2",
                          background: "#fcebeb",
                          color: "#a32d2d",
                          fontSize: 11.5,
                          fontWeight: 600,
                          cursor: "pointer",
                        }}
                      >
                        Delete Permanently
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Permanent Delete Confirmation Modal */}
      {forceDeleteTarget && (
        <PermanentDeleteModal
          faq={forceDeleteTarget}
          deleting={forceDeleting}
          onClose={() => setForceDeleteTarget(null)}
          onConfirm={handleForceDelete}
        />
      )}
    </div>
  );
}

export default FaqVersionHistoryView;
