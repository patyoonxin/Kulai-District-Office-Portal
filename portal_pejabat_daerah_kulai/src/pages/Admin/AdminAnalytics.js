import React, { useState, useEffect, useCallback } from "react";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
} from "recharts";
import { Card, SectionHeader, Btn } from "../../components/Admin/AdminUI";

const API_BASE = "http://127.0.0.1:8000/api";

const KULAI_ZONES = [
  "Senai",
  "Kulai Town",
  "Saleng",
  "Indahpura",
  "Bukit Batu",
  "Sedenak",
];

const QUERY_TYPES = [
  "Question",
  "Request",
  "Complaint",
  "Feedback",
  "Greeting",
  "Other",
];

const STANDARD_REPORTS = [
  {
    id: "monthly",
    title: "Monthly Summary",
    desc: "Filtered complaint metrics, resolution trends, and category breakdown",
    tag: "Complaints",
  },
  {
    id: "chatbot",
    title: "Chatbot Analytics",
    desc: "Conversation volume, daily sessions, and common chatbot topics",
    tag: "Chatbot",
  },
  {
    id: "full",
    title: "Full Portal Report",
    desc: "Combined complaint analytics and chatbot insights in one export",
    tag: "Combined",
  },
];

const AI_PRESETS = [
  {
    label: "Cleanliness · 3 Months",
    prompt: "Cleanliness complaints and hotspots for the last 3 months in PDF",
  },
  {
    label: "Chatbot Topics & Intents",
    prompt:
      "Summarize chatbot query topics and common user requests for the last 6 months",
  },
  {
    label: "Zone Hotspots",
    prompt:
      "Analyze complaint hotspot zones across Kulai district for the last 6 months",
  },
];

const DENSITY_CARD_STYLES = {
  High: { bg: "#fef2f2", border: "#fca5a5", labelColor: "#dc2626" },
  Medium: { bg: "#fffbeb", border: "#fcd34d", labelColor: "#b45309" },
  Low: { bg: "#f8fafc", border: "#e2e8f0", labelColor: "#15803d" },
};

const TYPE_STYLES = {
  Question: { bg: "#dbeafe", color: "#1e40af" },
  Request: { bg: "#dcfce7", color: "#166534" },
  Complaint: { bg: "#fee2e2", color: "#991b1b" },
  Feedback: { bg: "#ede9fe", color: "#5b21b6" },
  Greeting: { bg: "#e0f2fe", color: "#075985" },
  Other: { bg: "#f3f4f6", color: "#374151" },
};

function getAuthHeaders(extra = {}) {
  const token =
    localStorage.getItem("authToken") || localStorage.getItem("token");
  return {
    Accept: "application/json",
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...extra,
  };
}

function normalizeZoneName(location) {
  const raw = String(location || "").trim();
  if (!raw) return "Unspecified";
  const lower = raw.toLowerCase();
  if (lower.includes("senai")) return "Senai";
  if (
    lower.includes("kulai town") ||
    lower.includes("bandar kulai") ||
    lower.includes("pekan kulai") ||
    lower.includes("kulaijaya")
  ) {
    return "Kulai Town";
  }
  if (lower.includes("saleng")) return "Saleng";
  if (lower.includes("indahpura") || lower.includes("indah pura")) {
    return "Indahpura";
  }
  if (lower.includes("bukit batu")) return "Bukit Batu";
  if (lower.includes("sedenak")) return "Sedenak";
  if (lower.includes("kulai")) return "Kulai Town";
  return raw;
}

function computeHotspotsFromRows(rows) {
  const list = Array.isArray(rows) ? rows : [];
  const total = list.length;

  const grouped = {};
  KULAI_ZONES.forEach((zone) => {
    grouped[zone] = { zone, count: 0, resolved: 0, categories: {} };
  });

  list.forEach((row) => {
    const zone = normalizeZoneName(row.location);
    if (!grouped[zone]) {
      grouped[zone] = { zone, count: 0, resolved: 0, categories: {} };
    }
    grouped[zone].count += 1;
    if (row.status === "Resolved") grouped[zone].resolved += 1;
    const cat = row.category || "Uncategorized";
    grouped[zone].categories[cat] = (grouped[zone].categories[cat] || 0) + 1;
  });

  const sorted = Object.values(grouped).sort((a, b) => b.count - a.count);
  const maxCount = sorted[0]?.count || 0;

  return sorted.map((g, idx) => {
    const dominantEntry = Object.entries(g.categories).sort(
      (a, b) => b[1] - a[1],
    )[0];
    const ratio = maxCount > 0 ? g.count / maxCount : 0;
    const density =
      g.count === 0
        ? "Low"
        : ratio >= 0.67
          ? "High"
          : ratio >= 0.34
            ? "Medium"
            : "Low";
    return {
      rank: idx + 1,
      zone: g.zone,
      count: g.count,
      share_pct: total > 0 ? Number(((g.count / total) * 100).toFixed(1)) : 0,
      dominant_category: dominantEntry ? dominantEntry[0] : "None",
      density,
      resolved: g.resolved,
      resolution_rate:
        g.count > 0 ? Number(((g.resolved / g.count) * 100).toFixed(1)) : 0,
    };
  });
}

function buildCSV(rows, columns) {
  const header = columns.map((c) => `"${c.label}"`).join(",");
  const body = rows.map((row) =>
    columns
      .map((c) => `"${String(row[c.key] ?? "").replace(/"/g, '""')}"`)
      .join(","),
  );
  return [header, ...body].join("\n");
}

function triggerDownloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

function openPrintablePdfWindow(title, bodyHtml) {
  const win = window.open("", "_blank");
  if (!win) return;
  const generatedAt = new Date().toLocaleString("ms-MY");
  win.document.write(`<!DOCTYPE html><html><head><title>${title}</title>
    <style>
      body { font-family: Arial, sans-serif; font-size: 12px; color: #111827; padding: 24px; }
      h2 { color: #1a4fa0; border-bottom: 2px solid #1a4fa0; padding-bottom: 8px; margin-bottom: 6px; }
      p.meta { font-size: 11px; color: #4b5563; margin-top: 0; margin-bottom: 16px; }
      table { width: 100%; border-collapse: collapse; margin-bottom: 16px; font-size: 11px; }
      th { background: #1a4fa0; color: #fff; text-align: left; padding: 7px 9px; }
      td { padding: 6px 9px; border-bottom: 1px solid #e5e7eb; }
      tr:nth-child(even) td { background: #f8fafc; }
    </style></head><body>
    <h2>${title}</h2>
    <p class="meta">Generated: ${generatedAt} | Portal Rasmi Pejabat Daerah Kulai</p>
    ${bodyHtml}
    </body></html>`);
  win.document.close();
  win.focus();
  setTimeout(() => win.print(), 350);
}

function QueryTypeBadge({ type }) {
  if (!type) return <span style={{ color: "#6b7280", fontSize: 12 }}>-</span>;
  const s = TYPE_STYLES[type] || TYPE_STYLES.Other;
  return (
    <span
      style={{
        display: "inline-block",
        padding: "2px 8px",
        borderRadius: 4,
        fontSize: 11,
        fontWeight: 600,
        background: s.bg,
        color: s.color,
      }}
    >
      {type}
    </span>
  );
}

function Modal({ open, onClose, title, subtitle, children }) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title}
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 1000,
        background: "rgba(15, 23, 42, 0.45)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: 16,
      }}
      onClick={onClose}
    >
      <div
        style={{
          background: "#ffffff",
          borderRadius: 12,
          padding: 24,
          maxWidth: 720,
          width: "100%",
          maxHeight: "88vh",
          overflowY: "auto",
          border: "1px solid #e5e7eb",
          boxShadow: "0 12px 32px rgba(15, 23, 42, 0.18)",
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "flex-start",
            gap: 12,
            marginBottom: 16,
            paddingBottom: 12,
            borderBottom: "1px solid #e5e7eb",
          }}
        >
          <div>
            <h2
              style={{
                margin: 0,
                fontSize: 17,
                fontWeight: 700,
                color: "#111827",
              }}
            >
              {title}
            </h2>
            {subtitle && (
              <p style={{ margin: "4px 0 0", fontSize: 12, color: "#4b5563" }}>
                {subtitle}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            style={{
              minWidth: 44,
              minHeight: 36,
              padding: "6px 12px",
              borderRadius: 6,
              border: "1px solid #d1d5db",
              background: "#f9fafb",
              color: "#374151",
              cursor: "pointer",
              fontSize: 12,
              fontWeight: 600,
            }}
          >
            Close
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

function AdminAnalytics() {
  const [activeTab, setActiveTab] = useState("overview");

  // ── Shared Backend Filters (cleared by default = All time) ────────────────
  const [monthRange, setMonthRange] = useState(null);
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [selectedCategoryId, setSelectedCategoryId] = useState("");
  const [selectedZone, setSelectedZone] = useState("");
  const [categories, setCategories] = useState([]);

  // ── Tab 1: Overview & Hotspots ────────────────────────────────────────────
  const [overviewData, setOverviewData] = useState(null);
  const [hotspotList, setHotspotList] = useState([]);
  const [loadingOverview, setLoadingOverview] = useState(true);
  const [overviewError, setOverviewError] = useState("");

  // ── Tab 2: AI Query Categorisation (UC024 - Persisted in DB) ──────────────
  const [catResults, setCatResults] = useState([]);
  const [catPersistedCount, setCatPersistedCount] = useState(0);
  const [catUnprocessedCount, setCatUnprocessedCount] = useState(0);
  const [catLoading, setCatLoading] = useState(false);
  const [catRunning, setCatRunning] = useState(false);
  const [catError, setCatError] = useState("");
  const [catTopicFilter, setCatTopicFilter] = useState("");
  const [catTypeFilter, setCatTypeFilter] = useState("");

  // ── Tab 3: Standard Reports & AI Assistant workspace ──────────────────────
  const [previewMeta, setPreviewMeta] = useState(null);
  const [previewPayload, setPreviewPayload] = useState(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [reportError, setReportError] = useState("");
  const [aiPrompt, setAiPrompt] = useState("");
  const [aiNotice, setAiNotice] = useState("");

  const buildFilterQuery = useCallback(
    (type = "monthly", { includeZone = true } = {}) => {
      const params = new URLSearchParams();
      if (type) params.set("type", type);
      if (startDate || endDate) {
        if (startDate) params.set("start_date", startDate);
        if (endDate) params.set("end_date", endDate);
      } else if (monthRange) {
        params.set("months", String(monthRange));
      }
      if (selectedCategoryId) params.set("category_id", selectedCategoryId);
      if (includeZone && selectedZone) params.set("zone", selectedZone);
      return params.toString();
    },
    [monthRange, startDate, endDate, selectedCategoryId, selectedZone],
  );

  useEffect(() => {
    let active = true;
    fetch(`${API_BASE}/complaint-categories/active`, {
      headers: getAuthHeaders(),
    })
      .then((res) => (res.ok ? res.json() : []))
      .then((json) => {
        if (!active) return;
        const list = Array.isArray(json)
          ? json
          : json.data || json.categories || [];
        setCategories(list);
      })
      .catch(() => {
        if (active) setCategories([]);
      });
    return () => {
      active = false;
    };
  }, []);

  const fetchOverview = useCallback(async () => {
    setLoadingOverview(true);
    setOverviewError("");
    try {
      const genQuery = buildFilterQuery("monthly", { includeZone: true });
      const hotQuery = buildFilterQuery(null, { includeZone: false });

      const [genRes, hotRes] = await Promise.all([
        fetch(`${API_BASE}/admin/analytics/generate?${genQuery}`, {
          headers: getAuthHeaders(),
        }),
        fetch(`${API_BASE}/admin/analytics/hotspots?${hotQuery}`, {
          headers: getAuthHeaders(),
        }),
      ]);

      const genJson = await genRes.json().catch(() => ({}));
      const hotJson = await hotRes.json().catch(() => ({}));

      if (!genRes.ok) {
        throw new Error(
          genJson.message || `Failed to load analytics (HTTP ${genRes.status}).`,
        );
      }
      setOverviewData(genJson);
      setHotspotList(
        hotRes.ok && Array.isArray(hotJson.hotspots)
          ? hotJson.hotspots
          : Array.isArray(genJson.hotspots)
            ? genJson.hotspots
            : [],
      );
    } catch (err) {
      setOverviewError(
        err.message ||
        "Unable to load analytics data. Check your admin session and try again.",
      );
    } finally {
      setLoadingOverview(false);
    }
  }, [buildFilterQuery]);

  useEffect(() => {
    fetchOverview();
  }, [fetchOverview]);

  const fetchPersistedCategorisation = useCallback(async () => {
    setCatLoading(true);
    setCatError("");
    try {
      const res = await fetch(
        `${API_BASE}/admin/chatbot/categorize?mode=persisted`,
        { headers: getAuthHeaders() },
      );
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(
          json.message || "Failed to load persisted query categories.",
        );
      }
      setCatResults(json.results || []);
      setCatPersistedCount(json.persisted_count ?? 0);
      setCatUnprocessedCount(json.unprocessed_count ?? 0);
    } catch (err) {
      setCatError(
        err.message || "Failed to load persisted query categories.",
      );
    } finally {
      setCatLoading(false);
    }
  }, []);

  useEffect(() => {
    if (activeTab === "categorisation") {
      fetchPersistedCategorisation();
    }
  }, [activeTab, fetchPersistedCategorisation]);

  const handleRunCategorisation = async () => {
    setCatRunning(true);
    setCatError("");
    try {
      const res = await fetch(`${API_BASE}/admin/chatbot/categorize`, {
        method: "POST",
        headers: getAuthHeaders(),
      });
      const json = await res.json().catch(() => ({}));
      if (Array.isArray(json.results)) {
        setCatResults(json.results);
        setCatPersistedCount(json.persisted_count ?? 0);
        setCatUnprocessedCount(json.unprocessed_count ?? 0);
      }
      if (!res.ok || json.categorize_failed) {
        throw new Error(
          json.error ||
          json.message ||
          "Categorisation failed. Please try again.",
        );
      }
    } catch (err) {
      setCatError(err.message || "Categorisation failed. Please try again.");
    } finally {
      setCatRunning(false);
    }
  };

  const openReportPreview = async (meta) => {
    setPreviewMeta(meta);
    setPreviewPayload(null);
    setPreviewLoading(true);
    setReportError("");
    try {
      const query = buildFilterQuery(meta.id);
      const res = await fetch(`${API_BASE}/admin/analytics/generate?${query}`, {
        headers: getAuthHeaders(),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(json.message || "Failed to generate report preview.");
      }
      setPreviewPayload(json);
    } catch (err) {
      setReportError(err.message || "Failed to generate report preview.");
    } finally {
      setPreviewLoading(false);
    }
  };

  const exportReportCsv = (meta, payload) => {
    if (!payload) return;
    const dateStamp = new Date().toISOString().slice(0, 10);
    const filename = `${meta.title.replace(/\s+/g, "_")}_${dateStamp}.csv`;

    const compCols = [
      { key: "record_id", label: "Record ID" },
      { key: "title", label: "Title" },
      { key: "category", label: "Category" },
      { key: "location", label: "Location" },
      { key: "status", label: "Status" },
      { key: "created_at", label: "Date" },
    ];
    const chatCols = [
      { key: "topic", label: "Topic" },
      { key: "count", label: "Queries" },
      { key: "pct", label: "Share" },
    ];

    let csv = "";
    if (meta.id === "monthly") {
      csv = buildCSV(payload.rows || [], compCols);
    } else if (meta.id === "chatbot") {
      csv = buildCSV(payload.chatbot?.common_questions || [], chatCols);
    } else {
      csv = `Monthly Summary (Complaints)\n${buildCSV(payload.rows || [], compCols)}\n\nChatbot Analytics\n${buildCSV(payload.chatbot?.common_questions || [], chatCols)}`;
    }

    triggerDownloadBlob(
      new Blob([csv], { type: "text/csv;charset=utf-8;" }),
      filename,
    );
  };

  const exportReportPdf = (meta, payload) => {
    if (!payload) return;
    let html = "";
    if (payload.rows) {
      const rowsHtml = payload.rows
        .map(
          (r) =>
            `<tr><td>${r.record_id || "-"}</td><td>${r.title || "-"}</td><td>${r.category || "-"}</td><td>${r.location || "-"}</td><td>${r.status || "-"}</td><td>${r.created_at || "-"}</td></tr>`,
        )
        .join("");
      html += `<h3>Complaints</h3><table><thead><tr><th>Record ID</th><th>Title</th><th>Category</th><th>Location</th><th>Status</th><th>Date</th></tr></thead><tbody>${rowsHtml || '<tr><td colspan="6">No records</td></tr>'}</tbody></table>`;
    }
    if (payload.chatbot) {
      const topicsHtml = (payload.chatbot.common_questions || [])
        .map(
          (t) =>
            `<tr><td>${t.topic || "-"}</td><td>${t.count ?? 0}</td><td>${t.pct || "0%"}</td></tr>`,
        )
        .join("");
      html += `<h3>Chatbot Topics</h3><table><thead><tr><th>Topic</th><th>Queries</th><th>Share</th></tr></thead><tbody>${topicsHtml || '<tr><td colspan="3">No chatbot topics</td></tr>'}</tbody></table>`;
    }
    openPrintablePdfWindow(meta.title, html);
  };

  const resetFilters = () => {
    setMonthRange(null);
    setStartDate("");
    setEndDate("");
    setSelectedCategoryId("");
    setSelectedZone("");
  };

  // ── Derived display values directly from backend response ─────────────────
  const summary = overviewData?.summary || {
    total: 0,
    resolved: 0,
    in_progress: 0,
    pending: 0,
    rejected: 0,
    resolution_rate: 0,
  };

  const hotspots =
    hotspotList.length > 0
      ? hotspotList
      : computeHotspotsFromRows(overviewData?.rows);

  const topHotspot = hotspots.find((h) => h.count > 0) || null;
  const displayedHotspots = hotspots.slice(0, 6);

  const trendData = (overviewData?.monthly_breakdown || []).map((m) => ({
    month: m.month ? m.month.split(" ")[0] : "",
    received: m.received ?? m.count ?? 0,
    resolved: m.resolved ?? 0,
  }));

  const resolutionByCategory = Object.entries(
    overviewData?.resolution_by_category || {},
  )
    .map(([category, stats]) => ({
      category,
      total: stats.total ?? 0,
      resolved: stats.resolved ?? 0,
      rate: stats.rate ?? 0,
    }))
    .sort((a, b) => b.rate - a.rate);

  const nowMs = Date.now();
  const attentionQueue = (overviewData?.rows || [])
    .filter((r) => r.status === "Pending" || r.status === "In Progress")
    .map((r) => {
      const parsed = Date.parse(r.created_at || "");
      const daysOpen = Number.isNaN(parsed)
        ? 0
        : Math.max(0, Math.floor((nowMs - parsed) / (1000 * 60 * 60 * 24)));
      return {
        ...r,
        zone: normalizeZoneName(r.location),
        daysOpen,
      };
    })
    .sort((a, b) => {
      if (b.daysOpen !== a.daysOpen) return b.daysOpen - a.daysOpen;
      if (a.status === "Pending" && b.status !== "Pending") return -1;
      if (b.status === "Pending" && a.status !== "Pending") return 1;
      return 0;
    })
    .slice(0, 5);

  const uniqueCatTopics = [
    ...new Set(catResults.map((r) => r.topic).filter(Boolean)),
  ];
  const filteredCatResults = catResults.filter((r) => {
    if (catTopicFilter && r.topic !== catTopicFilter) return false;
    if (catTypeFilter && r.type !== catTypeFilter) return false;
    return true;
  });

  const periodLabel =
    startDate || endDate
      ? `${startDate || "Start"} to ${endDate || "Today"}`
      : monthRange
        ? `Last ${monthRange} months`
        : "All time";

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      {/* 3-Tab Navigation Header (Figma Pages 1, 2, 3) */}
      <div
        role="tablist"
        aria-label="Analytics sections"
        style={{
          display: "flex",
          flexWrap: "wrap",
          gap: 4,
          borderBottom: "1px solid #d1d5db",
          background: "#ffffff",
          padding: "8px 12px 0",
          borderRadius: "10px 10px 0 0",
        }}
      >
        {[
          { key: "overview", label: "Overview & Hotspots" },
          { key: "categorisation", label: "AI Query Categorisation" },
          { key: "reports", label: "Standard & AI Reports" },
        ].map((tab) => {
          const isActive = activeTab === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => setActiveTab(tab.key)}
              style={{
                minHeight: 44,
                padding: "10px 18px",
                fontSize: 13,
                fontWeight: isActive ? 700 : 500,
                color: isActive ? "#1a4fa0" : "#4b5563",
                background: "transparent",
                border: "none",
                borderBottom: isActive
                  ? "3px solid #1a4fa0"
                  : "3px solid transparent",
                marginBottom: -1,
                cursor: "pointer",
                transition: "color 0.15s",
              }}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* =================================================================== */}
      {/* TAB 1: OVERVIEW & HOTSPOTS (Figma 8:2)                              */}
      {/* =================================================================== */}
      {activeTab === "overview" && (
        <div role="tabpanel" aria-label="Overview and Hotspots">
          {/* Backend Filter Bar */}
          <Card
            style={{
              marginBottom: 16,
              padding: "14px 18px",
              borderRadius: 10,
            }}
          >
            <div
              style={{
                display: "flex",
                flexWrap: "wrap",
                alignItems: "flex-end",
                gap: 12,
              }}
            >
              <div>
                <div
                  style={{
                    fontSize: 11,
                    fontWeight: 600,
                    color: "#374151",
                    marginBottom: 6,
                  }}
                >
                  Timeframe
                </div>
                <div style={{ display: "flex", gap: 6 }}>
                  {[3, 6, 12].map((m) => {
                    const selected = !startDate && !endDate && monthRange === m;
                    return (
                      <button
                        key={m}
                        type="button"
                        onClick={() => {
                          setStartDate("");
                          setEndDate("");
                          setMonthRange(monthRange === m ? null : m);
                        }}
                        style={{
                          minHeight: 36,
                          padding: "6px 12px",
                          fontSize: 12,
                          fontWeight: 600,
                          borderRadius: 6,
                          cursor: "pointer",
                          border: selected
                            ? "1px solid #1a4fa0"
                            : "1px solid #d1d5db",
                          background: selected ? "#1a4fa0" : "#ffffff",
                          color: selected ? "#ffffff" : "#1f2937",
                        }}
                      >
                        {m} Months
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label
                  htmlFor="analytics-start-date"
                  style={{
                    display: "block",
                    fontSize: 11,
                    fontWeight: 600,
                    color: "#374151",
                    marginBottom: 6,
                  }}
                >
                  From
                </label>
                <input
                  id="analytics-start-date"
                  type="date"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  style={{
                    minHeight: 36,
                    padding: "4px 10px",
                    fontSize: 12,
                    borderRadius: 6,
                    border: "1px solid #d1d5db",
                    color: "#111827",
                    background: "#ffffff",
                  }}
                />
              </div>

              <div>
                <label
                  htmlFor="analytics-end-date"
                  style={{
                    display: "block",
                    fontSize: 11,
                    fontWeight: 600,
                    color: "#374151",
                    marginBottom: 6,
                  }}
                >
                  To
                </label>
                <input
                  id="analytics-end-date"
                  type="date"
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  style={{
                    minHeight: 36,
                    padding: "4px 10px",
                    fontSize: 12,
                    borderRadius: 6,
                    border: "1px solid #d1d5db",
                    color: "#111827",
                    background: "#ffffff",
                  }}
                />
              </div>

              <div>
                <label
                  htmlFor="analytics-category"
                  style={{
                    display: "block",
                    fontSize: 11,
                    fontWeight: 600,
                    color: "#374151",
                    marginBottom: 6,
                  }}
                >
                  Category
                </label>
                <select
                  id="analytics-category"
                  value={selectedCategoryId}
                  onChange={(e) => setSelectedCategoryId(e.target.value)}
                  style={{
                    minHeight: 36,
                    padding: "4px 10px",
                    fontSize: 12,
                    borderRadius: 6,
                    border: "1px solid #d1d5db",
                    color: "#111827",
                    background: "#ffffff",
                    cursor: "pointer",
                    minWidth: 150,
                  }}
                >
                  <option value="">All Categories</option>
                  {categories.map((cat) => (
                    <option key={cat.id} value={cat.id}>
                      {cat.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="analytics-zone"
                  style={{
                    display: "block",
                    fontSize: 11,
                    fontWeight: 600,
                    color: "#374151",
                    marginBottom: 6,
                  }}
                >
                  Kulai Zone
                </label>
                <select
                  id="analytics-zone"
                  value={selectedZone}
                  onChange={(e) => setSelectedZone(e.target.value)}
                  style={{
                    minHeight: 36,
                    padding: "4px 10px",
                    fontSize: 12,
                    borderRadius: 6,
                    border: "1px solid #d1d5db",
                    color: "#111827",
                    background: "#ffffff",
                    cursor: "pointer",
                    minWidth: 140,
                  }}
                >
                  <option value="">All Zones</option>
                  {KULAI_ZONES.map((z) => (
                    <option key={z} value={z}>
                      {z}
                    </option>
                  ))}
                </select>
              </div>

              <Btn small onClick={resetFilters} style={{ minHeight: 36 }}>
                Reset
              </Btn>
            </div>
          </Card>

          {overviewError && (
            <div
              role="alert"
              style={{
                background: "#fef2f2",
                border: "1px solid #fecaca",
                borderRadius: 8,
                padding: "12px 16px",
                marginBottom: 16,
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                gap: 12,
                color: "#991b1b",
                fontSize: 13,
              }}
            >
              <span>{overviewError}</span>
              <Btn small onClick={fetchOverview}>
                Retry
              </Btn>
            </div>
          )}

          {/* 4-Cell Data-Dense KPI Strip */}
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))",
              background: "#ffffff",
              border: "1px solid #e5e7eb",
              borderRadius: 10,
              marginBottom: 16,
              overflow: "hidden",
            }}
          >
            {[
              {
                label: "Total Complaints",
                value: loadingOverview ? "..." : summary.total,
                sub: periodLabel,
                valueColor: "#111827",
              },
              {
                label: "Resolution Rate",
                value: loadingOverview ? "..." : `${summary.resolution_rate}%`,
                sub: `${summary.resolved} resolved`,
                valueColor: "#166534",
              },
              {
                label: "In Progress",
                value: loadingOverview ? "..." : summary.in_progress,
                sub: `${summary.pending} pending review`,
                valueColor: "#1a4fa0",
              },
              {
                label: "Top Hotspot Zone",
                value: loadingOverview
                  ? "..."
                  : topHotspot
                    ? topHotspot.zone
                    : "None",
                sub: topHotspot
                  ? `${topHotspot.count} complaints (${topHotspot.share_pct}%)`
                  : "No zone records in filter",
                valueColor: "#991b1b",
              },
            ].map((cell, idx) => (
              <div
                key={cell.label}
                style={{
                  padding: "16px 18px",
                  borderRight: idx < 3 ? "1px solid #e5e7eb" : "none",
                }}
              >
                <div
                  style={{
                    fontSize: 11,
                    fontWeight: 600,
                    color: "#4b5563",
                    textTransform: "uppercase",
                    letterSpacing: "0.04em",
                    marginBottom: 6,
                  }}
                >
                  {cell.label}
                </div>
                <div
                  style={{
                    fontSize: 22,
                    fontWeight: 700,
                    color: cell.valueColor,
                    lineHeight: 1.2,
                  }}
                >
                  {cell.value}
                </div>
                <div style={{ fontSize: 12, color: "#4b5563", marginTop: 4 }}>
                  {cell.sub}
                </div>
              </div>
            ))}
          </div>

          {/* Row 1: Where are complaints concentrating? + Which categories resolve fastest? */}
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(340px, 1fr))",
              gap: 16,
              marginBottom: 16,
            }}
          >
            {/* Hotspot Zone Cards Grid */}
            <Card style={{ borderRadius: 12 }}>
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "flex-start",
                  gap: 12,
                  marginBottom: 16,
                }}
              >
                <div>
                  <h3
                    style={{
                      margin: 0,
                      fontSize: 16,
                      fontWeight: 700,
                      color: "#111827",
                    }}
                  >
                    Complaint Hotspot Analysis by Zone
                  </h3>
                  <p
                    style={{
                      margin: "3px 0 0",
                      fontSize: 12,
                      color: "#6b7280",
                    }}
                  >
                    Distribution of complaints across Kulai district zones
                  </p>
                </div>
                <span
                  style={{
                    fontSize: 11,
                    color: "#6b7280",
                    whiteSpace: "nowrap",
                    paddingTop: 2,
                  }}
                >
                  Filtered: {periodLabel}
                </span>
              </div>

              {loadingOverview ? (
                <div
                  style={{
                    padding: "40px 0",
                    textAlign: "center",
                    color: "#4b5563",
                    fontSize: 13,
                  }}
                >
                  Loading Kulai zone hotspots...
                </div>
              ) : (
                <>
                  <div
                    style={{
                      display: "grid",
                      gridTemplateColumns:
                        "repeat(auto-fit, minmax(175px, 1fr))",
                      gap: 10,
                      marginBottom: 14,
                    }}
                  >
                    {displayedHotspots.map((z) => {
                      const style =
                        DENSITY_CARD_STYLES[z.density] ||
                        DENSITY_CARD_STYLES.Low;
                      const isSelected = selectedZone === z.zone;
                      return (
                        <button
                          key={z.zone}
                          type="button"
                          onClick={() =>
                            setSelectedZone(isSelected ? "" : z.zone)
                          }
                          style={{
                            textAlign: "left",
                            padding: "12px 14px",
                            borderRadius: 10,
                            background: style.bg,
                            border: isSelected
                              ? "2px solid #1a4fa0"
                              : `1px solid ${style.border}`,
                            cursor: "pointer",
                            transition: "border-color 0.15s",
                          }}
                        >
                          <div
                            style={{
                              display: "flex",
                              justifyContent: "space-between",
                              alignItems: "center",
                              marginBottom: 6,
                              gap: 6,
                            }}
                          >
                            <span
                              style={{
                                fontSize: 13,
                                fontWeight: 700,
                                color: "#111827",
                              }}
                            >
                              {z.zone}
                            </span>
                            <span
                              style={{
                                fontSize: 11,
                                fontWeight: 600,
                                color: style.labelColor,
                              }}
                            >
                              {z.density}
                            </span>
                          </div>
                          <div
                            style={{
                              fontSize: 22,
                              fontWeight: 700,
                              color: "#111827",
                              lineHeight: 1.15,
                              marginBottom: 6,
                            }}
                          >
                            {z.count}
                          </div>
                          <div style={{ fontSize: 11, color: "#4b5563" }}>
                            {z.count > 0
                              ? `Top: ${z.dominant_category}`
                              : "No complaints"}
                          </div>
                        </button>
                      );
                    })}
                  </div>

                  {/* Bottom Insight Callout Bar */}
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      flexWrap: "wrap",
                      gap: 10,
                      padding: "10px 14px",
                      borderRadius: 8,
                      background: "#eff6ff",
                      border: "1px solid #bfdbfe",
                      fontSize: 12,
                      color: "#1e40af",
                    }}
                  >
                    <span>
                      {topHotspot
                        ? `${topHotspot.zone} accounts for ${topHotspot.share_pct}% of filtered complaints, predominantly under ${topHotspot.dominant_category}.`
                        : "No complaint records found for the selected filter period."}
                    </span>
                    {topHotspot && (
                      <button
                        type="button"
                        onClick={() =>
                          setSelectedZone(
                            selectedZone === topHotspot.zone
                              ? ""
                              : topHotspot.zone,
                          )
                        }
                        style={{
                          background: "none",
                          border: "none",
                          padding: 0,
                          fontSize: 12,
                          fontWeight: 700,
                          color: "#1a4fa0",
                          cursor: "pointer",
                        }}
                      >
                        {selectedZone === topHotspot.zone
                          ? "Clear zone filter"
                          : `Filter by ${topHotspot.zone}`}
                      </button>
                    )}
                  </div>
                </>
              )}
            </Card>

            {/* Which categories resolve fastest? */}
            <Card style={{ borderRadius: 12 }}>
              <div style={{ marginBottom: 16 }}>
                <h3
                  style={{
                    margin: 0,
                    fontSize: 16,
                    fontWeight: 700,
                    color: "#111827",
                  }}
                >
                  Resolution Rate by Category
                </h3>
                <p
                  style={{
                    margin: "3px 0 0",
                    fontSize: 12,
                    color: "#6b7280",
                  }}
                >
                  Percentage of resolved complaints across official categories
                </p>
              </div>
              {loadingOverview ? (
                <div
                  style={{
                    padding: "40px 0",
                    textAlign: "center",
                    color: "#4b5563",
                    fontSize: 13,
                  }}
                >
                  Loading category resolution rates...
                </div>
              ) : resolutionByCategory.length === 0 ? (
                <div
                  style={{
                    padding: "40px 0",
                    textAlign: "center",
                    color: "#4b5563",
                    fontSize: 13,
                  }}
                >
                  No category records match the current filters.
                </div>
              ) : (
                <div
                  style={{ display: "flex", flexDirection: "column", gap: 14 }}
                >
                  {resolutionByCategory.map((item) => {
                    const barColor =
                      item.rate >= 70
                        ? "#1a4fa0"
                        : item.rate >= 50
                          ? "#3b82f6"
                          : "#dc2626";
                    return (
                      <div key={item.category}>
                        <div
                          style={{
                            display: "flex",
                            justifyContent: "space-between",
                            fontSize: 12,
                            marginBottom: 6,
                          }}
                        >
                          <span style={{ fontWeight: 600, color: "#111827" }}>
                            {item.category}{" "}
                            <span style={{ fontWeight: 400, color: "#6b7280" }}>
                              ({item.resolved}/{item.total})
                            </span>
                          </span>
                          <span
                            style={{
                              fontWeight: 700,
                              color: item.rate < 50 ? "#dc2626" : "#111827",
                            }}
                          >
                            {item.rate}%
                          </span>
                        </div>
                        <div
                          style={{
                            height: 7,
                            background: "#f1f5f9",
                            borderRadius: 999,
                            overflow: "hidden",
                          }}
                        >
                          <div
                            style={{
                              width: `${item.rate}%`,
                              height: "100%",
                              background: barColor,
                              borderRadius: 999,
                            }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </Card>
          </div>

          {/* Row 2: Are complaints being resolved as fast as they arrive? + Which complaint categories occur most? */}
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(340px, 1fr))",
              gap: 16,
            }}
          >
            {/* Grouped Bar Chart: Received (Blue) vs Resolved (Grey) */}
            <Card style={{ borderRadius: 12 }}>
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "flex-start",
                  gap: 12,
                  marginBottom: 14,
                }}
              >
                <div>
                  <h3
                    style={{
                      margin: 0,
                      fontSize: 16,
                      fontWeight: 700,
                      color: "#111827",
                    }}
                  >
                    Monthly Complaint Volume and Resolution Trend
                  </h3>
                  <p
                    style={{
                      margin: "3px 0 0",
                      fontSize: 12,
                      color: "#6b7280",
                    }}
                  >
                    Comparison of received versus resolved complaints ({periodLabel})
                  </p>
                </div>
                <span
                  style={{
                    fontSize: 11,
                    color: "#6b7280",
                    whiteSpace: "nowrap",
                    paddingTop: 2,
                  }}
                >
                  Blue: Received · Grey: Resolved
                </span>
              </div>

              {loadingOverview ? (
                <div
                  style={{
                    height: 220,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    color: "#4b5563",
                    fontSize: 13,
                  }}
                >
                  Loading monthly trend...
                </div>
              ) : trendData.length === 0 ||
                trendData.every((d) => d.received === 0) ? (
                <div
                  style={{
                    height: 220,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    color: "#4b5563",
                    fontSize: 13,
                    textAlign: "center",
                  }}
                >
                  No complaint trend data in this period. Try selecting 12
                  Months.
                </div>
              ) : (
                <ResponsiveContainer width="100%" height={220}>
                  <BarChart data={trendData} barGap={4} barSize={14}>
                    <XAxis
                      dataKey="month"
                      tick={{ fontSize: 11, fill: "#6b7280" }}
                      axisLine={{ stroke: "#e5e7eb" }}
                      tickLine={false}
                    />
                    <YAxis
                      tick={{ fontSize: 11, fill: "#6b7280" }}
                      axisLine={{ stroke: "#e5e7eb" }}
                      tickLine={false}
                      allowDecimals={false}
                      width={28}
                    />
                    <Tooltip
                      contentStyle={{
                        fontSize: 12,
                        borderRadius: 8,
                        border: "1px solid #d1d5db",
                      }}
                    />
                    <Bar
                      dataKey="received"
                      name="Received"
                      fill="#1a4fa0"
                      radius={[4, 4, 0, 0]}
                    />
                    <Bar
                      dataKey="resolved"
                      name="Resolved"
                      fill="#9ca3af"
                      radius={[4, 4, 0, 0]}
                    />
                  </BarChart>
                </ResponsiveContainer>
              )}
            </Card>

            {/* Action Queue: Which complaints need attention first? */}
            <Card style={{ borderRadius: 12 }}>
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "flex-start",
                  gap: 12,
                  marginBottom: 14,
                }}
              >
                <div>
                  <h3
                    style={{
                      margin: 0,
                      fontSize: 16,
                      fontWeight: 700,
                      color: "#111827",
                    }}
                  >
                    Unresolved Complaints Priority Queue
                  </h3>
                  <p
                    style={{
                      margin: "3px 0 0",
                      fontSize: 12,
                      color: "#6b7280",
                    }}
                  >
                    Longest-open pending and in-progress cases requiring review
                  </p>
                </div>
                <span
                  style={{
                    fontSize: 11,
                    fontWeight: 600,
                    color: attentionQueue.length > 0 ? "#b45309" : "#15803d",
                    whiteSpace: "nowrap",
                    paddingTop: 2,
                  }}
                >
                  {attentionQueue.length} open shown
                </span>
              </div>

              {loadingOverview ? (
                <div
                  style={{
                    height: 220,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    color: "#4b5563",
                    fontSize: 13,
                  }}
                >
                  Loading unresolved complaints...
                </div>
              ) : attentionQueue.length === 0 ? (
                <div
                  style={{
                    height: 220,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    color: "#15803d",
                    fontSize: 13,
                    textAlign: "center",
                  }}
                >
                  All complaints in this filter period have been resolved.
                </div>
              ) : (
                <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                  {attentionQueue.map((item) => {
                    const isPending = item.status === "Pending";
                    return (
                      <div
                        key={item.record_id}
                        style={{
                          display: "flex",
                          justifyContent: "space-between",
                          alignItems: "center",
                          gap: 12,
                          padding: "10px 12px",
                          borderRadius: 8,
                          background: "#f8fafc",
                          border: "1px solid #e5e7eb",
                        }}
                      >
                        <div style={{ minWidth: 0, flex: 1 }}>
                          <div
                            style={{
                              fontSize: 12,
                              fontWeight: 600,
                              color: "#111827",
                              overflow: "hidden",
                              textOverflow: "ellipsis",
                              whiteSpace: "nowrap",
                            }}
                          >
                            {item.title}
                          </div>
                          <div
                            style={{
                              fontSize: 11,
                              color: "#6b7280",
                              marginTop: 2,
                            }}
                          >
                            {item.record_id} · {item.zone} · {item.category}
                          </div>
                        </div>
                        <div
                          style={{
                            display: "flex",
                            alignItems: "center",
                            gap: 8,
                            flexShrink: 0,
                          }}
                        >
                          <span
                            style={{
                              fontSize: 11,
                              fontWeight: 600,
                              padding: "2px 8px",
                              borderRadius: 4,
                              background: isPending ? "#fef3c7" : "#dbeafe",
                              color: isPending ? "#92400e" : "#1e40af",
                            }}
                          >
                            {item.status}
                          </span>
                          <span
                            style={{
                              fontSize: 11,
                              fontWeight: 600,
                              color: item.daysOpen >= 14 ? "#dc2626" : "#4b5563",
                              minWidth: 52,
                              textAlign: "right",
                            }}
                          >
                            {item.daysOpen === 0
                              ? "Today"
                              : `${item.daysOpen}d open`}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </Card>
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* TAB 2: AI QUERY CATEGORISATION UC024 (Figma 14:2 - Ready for Step 4)*/}
      {/* =================================================================== */}
      {activeTab === "categorisation" && (
        <div role="tabpanel" aria-label="AI Query Categorisation">
          <Card style={{ borderRadius: 10 }}>
            <div
              style={{
                display: "flex",
                flexWrap: "wrap",
                justifyContent: "space-between",
                alignItems: "center",
                gap: 12,
                marginBottom: 16,
              }}
            >
              <div>
                <h2
                  style={{
                    margin: 0,
                    fontSize: 17,
                    fontWeight: 700,
                    color: "#111827",
                  }}
                >
                  AI Query Categorisation
                </h2>
                <p
                  style={{ margin: "4px 0 0", fontSize: 12, color: "#4b5563" }}
                >
                  Persisted in database. Only unprocessed user messages are sent
                  to Gemini with automatic single retry.
                </p>
              </div>
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 10,
                  flexWrap: "wrap",
                }}
              >
                <span
                  style={{
                    fontSize: 12,
                    fontWeight: 600,
                    padding: "6px 10px",
                    borderRadius: 6,
                    background: "#dcfce7",
                    color: "#166534",
                  }}
                >
                  Persisted: {catPersistedCount}
                </span>
                <span
                  style={{
                    fontSize: 12,
                    fontWeight: 600,
                    padding: "6px 10px",
                    borderRadius: 6,
                    background: "#fef3c7",
                    color: "#92400e",
                  }}
                >
                  Unprocessed: {catUnprocessedCount}
                </span>
                <Btn
                  primary
                  disabled={catRunning}
                  onClick={handleRunCategorisation}
                  style={{ minHeight: 44, background: "#1a4fa0" }}
                >
                  {catRunning ? "Categorising..." : "Categorise Unprocessed"}
                </Btn>
              </div>
            </div>

            {catError && (
              <div
                role="alert"
                style={{
                  background: "#fef2f2",
                  border: "1px solid #fecaca",
                  borderRadius: 8,
                  padding: "12px 16px",
                  marginBottom: 16,
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  gap: 12,
                  color: "#991b1b",
                  fontSize: 13,
                }}
              >
                <span>{catError}</span>
                <Btn
                  small
                  onClick={handleRunCategorisation}
                  disabled={catRunning}
                >
                  Retry
                </Btn>
              </div>
            )}

            <div
              style={{
                display: "flex",
                gap: 12,
                flexWrap: "wrap",
                marginBottom: 14,
              }}
            >
              <div>
                <label
                  htmlFor="cat-topic-filter"
                  style={{
                    display: "block",
                    fontSize: 11,
                    fontWeight: 600,
                    color: "#374151",
                    marginBottom: 4,
                  }}
                >
                  Category
                </label>
                <select
                  id="cat-topic-filter"
                  value={catTopicFilter}
                  onChange={(e) => setCatTopicFilter(e.target.value)}
                  style={{
                    minHeight: 36,
                    padding: "4px 10px",
                    fontSize: 12,
                    borderRadius: 6,
                    border: "1px solid #d1d5db",
                    background: "#ffffff",
                    color: "#111827",
                    cursor: "pointer",
                  }}
                >
                  <option value="">All Categories</option>
                  {uniqueCatTopics.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="cat-type-filter"
                  style={{
                    display: "block",
                    fontSize: 11,
                    fontWeight: 600,
                    color: "#374151",
                    marginBottom: 4,
                  }}
                >
                  Query Type
                </label>
                <select
                  id="cat-type-filter"
                  value={catTypeFilter}
                  onChange={(e) => setCatTypeFilter(e.target.value)}
                  style={{
                    minHeight: 36,
                    padding: "4px 10px",
                    fontSize: 12,
                    borderRadius: 6,
                    border: "1px solid #d1d5db",
                    background: "#ffffff",
                    color: "#111827",
                    cursor: "pointer",
                  }}
                >
                  <option value="">All Types</option>
                  {QUERY_TYPES.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {catLoading ? (
              <div
                style={{
                  padding: "32px 0",
                  textAlign: "center",
                  color: "#4b5563",
                  fontSize: 13,
                }}
              >
                Loading persisted chatbot queries...
              </div>
            ) : filteredCatResults.length === 0 ? (
              <div
                style={{
                  padding: "32px 0",
                  textAlign: "center",
                  color: "#4b5563",
                  fontSize: 13,
                }}
              >
                No chatbot queries match the selected filters.
              </div>
            ) : (
              <div style={{ overflowX: "auto" }}>
                <table
                  style={{
                    width: "100%",
                    borderCollapse: "collapse",
                    fontSize: 12,
                  }}
                >
                  <thead>
                    <tr
                      style={{
                        background: "#f8fafc",
                        borderBottom: "1px solid #e5e7eb",
                      }}
                    >
                      {[
                        "User Query",
                        "Category",
                        "Type",
                        "Intent",
                        "DB Status",
                        "Time",
                      ].map((h) => (
                        <th
                          key={h}
                          style={{
                            textAlign: "left",
                            padding: "9px 10px",
                            fontSize: 11,
                            fontWeight: 600,
                            color: "#4b5563",
                            whiteSpace: "nowrap",
                          }}
                        >
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {filteredCatResults.map((row, idx) => (
                      <tr
                        key={row.id || idx}
                        style={{ borderBottom: "1px solid #f1f5f9" }}
                      >
                        <td
                          style={{
                            padding: "10px",
                            color: "#111827",
                            maxWidth: 260,
                          }}
                        >
                          <div style={{ fontWeight: 500 }}>{row.query}</div>
                          <div style={{ fontSize: 11, color: "#6b7280" }}>
                            {row.user_name}
                          </div>
                        </td>
                        <td
                          style={{
                            padding: "10px",
                            fontWeight: 600,
                            color: "#1a4fa0",
                          }}
                        >
                          {row.topic}
                        </td>
                        <td style={{ padding: "10px" }}>
                          <QueryTypeBadge type={row.type} />
                        </td>
                        <td style={{ padding: "10px", color: "#374151" }}>
                          {row.intent || "-"}
                        </td>
                        <td style={{ padding: "10px" }}>
                          <span
                            style={{
                              display: "inline-block",
                              padding: "2px 8px",
                              borderRadius: 4,
                              fontSize: 11,
                              fontWeight: 600,
                              background:
                                row.status === "persisted"
                                  ? "#dcfce7"
                                  : "#fef3c7",
                              color:
                                row.status === "persisted"
                                  ? "#166534"
                                  : "#92400e",
                            }}
                          >
                            {row.status === "persisted"
                              ? "Persisted"
                              : "Unprocessed"}
                          </span>
                        </td>
                        <td
                          style={{
                            padding: "10px",
                            color: "#4b5563",
                            whiteSpace: "nowrap",
                          }}
                        >
                          {row.time}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </div>
      )}

      {/* =================================================================== */}
      {/* TAB 3: STANDARD & AI REPORTS (Figma 16:2)                           */}
      {/* =================================================================== */}
      {activeTab === "reports" && (
        <div
          role="tabpanel"
          aria-label="Standard and AI Reports"
          style={{ display: "flex", flexDirection: "column", gap: 16 }}
        >
          <Card style={{ borderRadius: 10 }}>
            <SectionHeader
              title="Standard Reports"
              right={
                <span style={{ fontSize: 12, color: "#4b5563" }}>
                  Active scope: {periodLabel}
                </span>
              }
            />
            {reportError && (
              <div
                role="alert"
                style={{
                  background: "#fef2f2",
                  border: "1px solid #fecaca",
                  borderRadius: 8,
                  padding: "10px 14px",
                  marginBottom: 14,
                  color: "#991b1b",
                  fontSize: 12,
                }}
              >
                {reportError}
              </div>
            )}
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
                gap: 12,
              }}
            >
              {STANDARD_REPORTS.map((rep) => (
                <div
                  key={rep.id}
                  style={{
                    border: "1px solid #e5e7eb",
                    borderRadius: 8,
                    padding: 16,
                    background: "#f8fafc",
                    display: "flex",
                    flexDirection: "column",
                    justifyContent: "space-between",
                    gap: 12,
                  }}
                >
                  <div>
                    <div
                      style={{
                        fontSize: 11,
                        fontWeight: 600,
                        color: "#1a4fa0",
                        marginBottom: 4,
                      }}
                    >
                      {rep.tag}
                    </div>
                    <div
                      style={{
                        fontSize: 15,
                        fontWeight: 700,
                        color: "#111827",
                      }}
                    >
                      {rep.title}
                    </div>
                    <p
                      style={{
                        margin: "6px 0 0",
                        fontSize: 12,
                        color: "#4b5563",
                        lineHeight: 1.45,
                      }}
                    >
                      {rep.desc}
                    </p>
                  </div>
                  <Btn
                    primary
                    small
                    onClick={() => openReportPreview(rep)}
                    style={{ minHeight: 40, background: "#1a4fa0" }}
                  >
                    Preview & Export
                  </Btn>
                </div>
              ))}
            </div>
          </Card>

          {/* Agentic AI Report Assistant Workspace (wired in Step 5) */}
          <Card style={{ borderRadius: 10 }}>
            <SectionHeader
              title="Agentic AI Report Assistant"
              right={
                <span style={{ fontSize: 12, color: "#4b5563" }}>
                  Ready for Step 5 backend integration
                </span>
              }
            />
            <div
              style={{
                display: "flex",
                flexWrap: "wrap",
                gap: 8,
                marginBottom: 12,
              }}
            >
              {AI_PRESETS.map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() => {
                    setAiPrompt(preset.prompt);
                    setAiNotice("");
                  }}
                  style={{
                    minHeight: 36,
                    padding: "6px 12px",
                    fontSize: 12,
                    fontWeight: 500,
                    borderRadius: 6,
                    border: "1px solid #cbd5e1",
                    background: "#f8fafc",
                    color: "#1f2937",
                    cursor: "pointer",
                  }}
                >
                  {preset.label}
                </button>
              ))}
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!aiPrompt.trim()) return;
                setAiNotice(
                  "AI Report Assistant backend endpoint (/api/admin/analytics/ai-report) will be connected in Step 5.",
                );
              }}
              style={{ display: "flex", gap: 10, flexWrap: "wrap" }}
            >
              <label
                htmlFor="ai-report-prompt"
                style={{
                  position: "absolute",
                  width: 1,
                  height: 1,
                  overflow: "hidden",
                }}
              >
                Natural language report request
              </label>
              <input
                id="ai-report-prompt"
                type="text"
                value={aiPrompt}
                onChange={(e) => setAiPrompt(e.target.value)}
                placeholder="e.g. Cleanliness complaints and hotspots for the last 3 months in PDF"
                style={{
                  flex: 1,
                  minWidth: 260,
                  minHeight: 44,
                  padding: "8px 14px",
                  borderRadius: 8,
                  border: "1px solid #d1d5db",
                  fontSize: 13,
                  color: "#111827",
                }}
              />
              <Btn
                type="submit"
                primary
                disabled={!aiPrompt.trim()}
                style={{ minHeight: 44, background: "#1a4fa0" }}
              >
                Generate AI Report
              </Btn>
            </form>
            {aiNotice && (
              <div
                style={{
                  marginTop: 12,
                  padding: "10px 14px",
                  borderRadius: 8,
                  background: "#eff6ff",
                  border: "1px solid #bfdbfe",
                  color: "#1e40af",
                  fontSize: 12,
                }}
              >
                {aiNotice}
              </div>
            )}
          </Card>
        </div>
      )}

      {/* Standard Report Preview Modal */}
      <Modal
        open={Boolean(previewMeta)}
        onClose={() => {
          setPreviewMeta(null);
          setPreviewPayload(null);
        }}
        title={previewMeta?.title || "Report Preview"}
        subtitle={previewMeta?.desc}
      >
        {previewLoading ? (
          <div
            style={{
              padding: "32px 0",
              textAlign: "center",
              color: "#4b5563",
              fontSize: 13,
            }}
          >
            Compiling filtered dataset from server...
          </div>
        ) : !previewPayload ? (
          <div
            style={{
              padding: "24px 0",
              textAlign: "center",
              color: "#991b1b",
              fontSize: 13,
            }}
          >
            Unable to load report data.
          </div>
        ) : (
          <div>
            {previewPayload.summary && (
              <div style={{ marginBottom: 16 }}>
                <div
                  style={{
                    fontSize: 12,
                    fontWeight: 700,
                    color: "#111827",
                    marginBottom: 8,
                  }}
                >
                  Complaints Summary
                </div>
                <div
                  style={{
                    display: "grid",
                    gridTemplateColumns: "repeat(4, 1fr)",
                    gap: 8,
                  }}
                >
                  {[
                    { label: "Total", value: previewPayload.summary.total },
                    {
                      label: "Resolved",
                      value: previewPayload.summary.resolved,
                    },
                    {
                      label: "In Progress",
                      value: previewPayload.summary.in_progress,
                    },
                    {
                      label: "Rate",
                      value: `${previewPayload.summary.resolution_rate}%`,
                    },
                  ].map((s) => (
                    <div
                      key={s.label}
                      style={{
                        background: "#f8fafc",
                        border: "1px solid #e5e7eb",
                        borderRadius: 6,
                        padding: "8px 10px",
                        textAlign: "center",
                      }}
                    >
                      <div
                        style={{
                          fontSize: 16,
                          fontWeight: 700,
                          color: "#1a4fa0",
                        }}
                      >
                        {s.value}
                      </div>
                      <div style={{ fontSize: 11, color: "#4b5563" }}>
                        {s.label}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {previewPayload.chatbot && (
              <div style={{ marginBottom: 16 }}>
                <div
                  style={{
                    fontSize: 12,
                    fontWeight: 700,
                    color: "#111827",
                    marginBottom: 8,
                  }}
                >
                  Chatbot Summary
                </div>
                <div
                  style={{
                    display: "grid",
                    gridTemplateColumns: "repeat(4, 1fr)",
                    gap: 8,
                  }}
                >
                  {[
                    {
                      label: "Conversations",
                      value: previewPayload.chatbot.total_conversations,
                    },
                    {
                      label: "Messages",
                      value: previewPayload.chatbot.total_messages,
                    },
                    {
                      label: "Open",
                      value: previewPayload.chatbot.stats?.open ?? 0,
                    },
                    {
                      label: "Closed",
                      value: previewPayload.chatbot.stats?.closed ?? 0,
                    },
                  ].map((s) => (
                    <div
                      key={s.label}
                      style={{
                        background: "#f8fafc",
                        border: "1px solid #e5e7eb",
                        borderRadius: 6,
                        padding: "8px 10px",
                        textAlign: "center",
                      }}
                    >
                      <div
                        style={{
                          fontSize: 16,
                          fontWeight: 700,
                          color: "#1a4fa0",
                        }}
                      >
                        {s.value}
                      </div>
                      <div style={{ fontSize: 11, color: "#4b5563" }}>
                        {s.label}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div
              style={{
                display: "flex",
                justifyContent: "flex-end",
                gap: 10,
                marginTop: 18,
              }}
            >
              <Btn
                onClick={() => exportReportCsv(previewMeta, previewPayload)}
                style={{ minHeight: 40 }}
              >
                Export CSV
              </Btn>
              <Btn
                primary
                onClick={() => exportReportPdf(previewMeta, previewPayload)}
                style={{ minHeight: 40, background: "#1a4fa0" }}
              >
                Export PDF
              </Btn>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}

export default AdminAnalytics;
