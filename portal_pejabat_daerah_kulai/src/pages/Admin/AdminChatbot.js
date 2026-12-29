import React, { useState, useEffect, useCallback } from "react";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Cell,
} from "recharts";
import {
  Card,
  SectionHeader,
  Btn,
} from "../../components/Admin/AdminUI";

const API_BASE = process.env.REACT_APP_API_URL || "http://127.0.0.1:8000/api";

function getAuthHeaders(extra = {}) {
  const token =
    localStorage.getItem("authToken") || localStorage.getItem("token");
  return {
    Accept: "application/json",
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...extra,
  };
}

const DAY_COLORS = [
  "#b5d4f4",
  "#b5d4f4",
  "#b5d4f4",
  "#b5d4f4",
  "#b5d4f4",
  "#b5d4f4",
  "#1a4fa0",
];

// Dynamic source badge — cycles through a palette per unique category name
const BADGE_PALETTE = [
  { bg: "#e8f0fb", color: "#1a4fa0" },
  { bg: "#eaf3de", color: "#3b6d11" },
  { bg: "#faeeda", color: "#854f0b" },
  { bg: "#fcebeb", color: "#a32d2d" },
  { bg: "#eeedfe", color: "#534ab7" },
  { bg: "#e1f5ee", color: "#1a6648" },
  { bg: "#f1efe8", color: "#555450" },
];
const badgeCache = {};
let badgeIndex = 0;
function getSourceStyle(source) {
  const key = (source || "General").toLowerCase();
  if (!badgeCache[key]) {
    badgeCache[key] = BADGE_PALETTE[badgeIndex % BADGE_PALETTE.length];
    badgeIndex++;
  }
  return badgeCache[key];
}

const TYPE_BADGE = {
  Question: { bg: "#e8f0fb", color: "#1a4fa0" },
  Request: { bg: "#eaf3de", color: "#3b6d11" },
  Complaint: { bg: "#fcebeb", color: "#a32d2d" },
  Feedback: { bg: "#eeedfe", color: "#534ab7" },
  Greeting: { bg: "#e1f5ee", color: "#1a6648" },
  Inquiry: { bg: "#e8f0fb", color: "#1a4fa0" },
  Other: { bg: "#f1efe8", color: "#555450" },
  Unclear: { bg: "#faeeda", color: "#854f0b" },
};

function SourceBadge({ source }) {
  const label = source || "General";
  const s = getSourceStyle(label);
  return (
    <span
      style={{
        background: s.bg,
        color: s.color,
        padding: "2px 9px",
        borderRadius: 6,
        fontSize: 11,
        fontWeight: 700,
        textTransform: "uppercase",
        letterSpacing: "0.3px",
      }}
    >
      {label}
    </span>
  );
}

function TypeBadge({ type }) {
  const s = TYPE_BADGE[type] || { bg: "#f1efe8", color: "#555" };
  return (
    <span
      style={{
        background: s.bg,
        color: s.color,
        padding: "2px 9px",
        borderRadius: 6,
        fontSize: 11,
        fontWeight: 600,
      }}
    >
      {type || "—"}
    </span>
  );
}

function ProgressBar({ value, max }) {
  const pct = max > 0 ? (value / max) * 100 : 0;
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
      <div
        style={{
          flex: 1,
          height: 6,
          background: "#eceae4",
          borderRadius: 4,
          overflow: "hidden",
        }}
      >
        <div
          style={{
            height: "100%",
            width: `${pct}%`,
            background: "#1a4fa0",
            borderRadius: 4,
          }}
        />
      </div>
      <span style={{ fontSize: 11, color: "#888780", minWidth: 32 }}>
        {Math.round(pct)}%
      </span>
    </div>
  );
}

function AdminChatbot() {
  // UC022 state
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  // UC023 state
  const [interpreted, setInterpreted] = useState([]);
  const [interpLoading, setInterpLoading] = useState(false);
  const [interpError, setInterpError] = useState("");
  const [interpRan, setInterpRan] = useState(false);

  // UC024 state
  const [catRows, setCatRows] = useState([]);
  const [catLoading, setCatLoading] = useState(false);
  const [catError, setCatError] = useState("");
  const [catRan, setCatRan] = useState(false);

  // Expandable category rows
  const [expandedCategory, setExpandedCategory] = useState(null);

  // Generate FAQ state
  // ── UC022: Fetch from DB ──────────────────────────────────────────────────
  const fetchAnalytics = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res = await fetch(`${API_BASE}/admin/chatbot/analyze`, {
        headers: getAuthHeaders(),
      });
      if (!res.ok) throw new Error("Failed to load data. Please try again.");
      setData(await res.json());
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  // ── UC023: Interpret queries via Gemini ───────────────────────────────────
  const fetchInterpret = useCallback(async () => {
    setInterpLoading(true);
    setInterpError("");
    setInterpRan(true);
    try {
      const res = await fetch(`${API_BASE}/admin/chatbot/interpret`, {
        headers: getAuthHeaders(),
      });
      if (!res.ok) throw new Error("AI service is currently unavailable.");
      const json = await res.json();
      setInterpreted(json.results || []);
    } catch (err) {
      setInterpError(err.message);
    } finally {
      setInterpLoading(false);
    }
  }, []);

  // ── UC024: Categorize unprocessed queries via Gemini (persisted in DB) ────
  const fetchCategorize = useCallback(async () => {
    setCatLoading(true);
    setCatError("");
    setCatRan(true);
    try {
      const res = await fetch(`${API_BASE}/admin/chatbot/categorize`, {
        method: "POST",
        headers: getAuthHeaders(),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || json.categorize_failed) {
        throw new Error(
          json.error ||
            json.message ||
            "Categorisation failed. Please try again.",
        );
      }
      // Build category rows grouped by persisted topic
      const grouped = {};
      (json.results || []).forEach((r) => {
        const topic = r.topic || "Other";
        if (!grouped[topic])
          grouped[topic] = { topic, count: 0, type: r.type, sample: r.query };
        grouped[topic].count++;
        if (!grouped[topic].type) grouped[topic].type = r.type;
        if (!grouped[topic].sample) grouped[topic].sample = r.query;
      });
      setCatRows(Object.values(grouped).sort((a, b) => b.count - a.count));
      fetchAnalytics();
    } catch (err) {
      setCatError(err.message || "Categorisation failed. Please try again.");
    } finally {
      setCatLoading(false);
    }
  }, [fetchAnalytics]);

  // ── Generate FAQ from conversations ───────────────────────────────────────
  const [faqGenLoading, setFaqGenLoading] = React.useState(false);
  const [faqGenResult, setFaqGenResult] = React.useState(null);
  const [faqGenError, setFaqGenError] = React.useState("");

  const [faqSelected, setFaqSelected] = React.useState([]);
  const [faqSaveLoading, setFaqSaveLoading] = React.useState(false);
  const [faqSaveResult, setFaqSaveResult] = React.useState("");

  const fetchGenerateFaq = async () => {
    setFaqGenLoading(true);
    setFaqGenError("");
    setFaqGenResult(null);
    setFaqSelected([]);
    setFaqSaveResult("");
    try {
      const res = await fetch(`${API_BASE}/admin/chatbot/generate-faq`, {
        method: "POST",
        headers: getAuthHeaders({ "Content-Type": "application/json" }),
      });
      const json = await res.json();
      if (!res.ok || !json.success)
        throw new Error(json.message || "Failed to generate FAQ.");
      setFaqGenResult(json);
      // Pre-select only suggestions that don't already exist in DB
      setFaqSelected(
        (json.suggestions || []).reduce((acc, s, i) => {
          if (!s.already_exists) acc.push(i);
          return acc;
        }, []),
      );
    } catch (err) {
      setFaqGenError(err.message);
    } finally {
      setFaqGenLoading(false);
    }
  };

  const toggleFaqSelect = (idx) => {
    setFaqSelected((prev) =>
      prev.includes(idx) ? prev.filter((i) => i !== idx) : [...prev, idx],
    );
  };

  const saveSelectedFaq = async () => {
    const suggestions = faqGenResult?.suggestions || [];
    const selected = suggestions.filter((_, i) => faqSelected.includes(i));
    if (selected.length === 0) return;
    setFaqSaveLoading(true);
    setFaqSaveResult("");
    try {
      const res = await fetch(`${API_BASE}/admin/chatbot/save-faq`, {
        method: "POST",
        headers: getAuthHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify({ selected }),
      });
      const json = await res.json();
      if (!res.ok || !json.success)
        throw new Error(json.message || "Failed to save.");
      setFaqSaveResult(json.message);
      setFaqGenResult(null);
      setFaqSelected([]);
    } catch (err) {
      setFaqSaveResult("Error: " + err.message);
    } finally {
      setFaqSaveLoading(false);
    }
  };

  useEffect(() => {
    fetchAnalytics();
    // UC023: interpret loaded manually via Refresh button to avoid rate limits
  }, [fetchAnalytics]);

  // ── Derived ───────────────────────────────────────────────────────────────
  const total = data?.total_conversations ?? 0;
  const totalMsgs = data?.total_messages ?? 0;
  const userMsgs = data?.user_messages ?? 0;
  const adminReps = data?.admin_replies ?? 0;
  const stats = data?.stats ?? { open: 0, closed: 0, pending: 0 };
  const daily = data?.daily_sessions ?? [];
  const questions = data?.common_questions ?? [];

  const totalCatCount = catRows.reduce((s, r) => s + r.count, 0);

  if (error) {
    return (
      <div
        role="alert"
        style={{
          background: "#fef2f2",
          border: "1px solid #fecaca",
          borderRadius: 12,
          padding: 24,
          textAlign: "center",
        }}
      >
        <div
          style={{
            fontSize: 14,
            fontWeight: 600,
            color: "#991b1b",
            marginBottom: 10,
          }}
        >
          {error}
        </div>
        <Btn
          primary
          onClick={fetchAnalytics}
          style={{ background: "#12356b", borderRadius: 8 }}
        >
          Retry
        </Btn>
      </div>
    );
  }

  if (!loading && data?.no_data) {
    return (
      <div
        style={{
          background: "#f8fafc",
          border: "1px solid #e2e8f0",
          borderRadius: 14,
          padding: 40,
          textAlign: "center",
        }}
      >
        <div style={{ fontSize: 15, fontWeight: 700, color: "#0f172a" }}>
          No chatbot data available
        </div>
        <div style={{ fontSize: 12, color: "#64748b", marginTop: 6 }}>
          Check back once citizens have started chatbot conversations.
        </div>
      </div>
    );
  }

  const cardStyle = {
    borderRadius: 14,
    border: "1px solid #e2e8f0",
    boxShadow: "0 1px 3px rgba(15, 23, 42, 0.05)",
  };

  const primaryBtnStyle = {
    background: "#12356b",
    borderRadius: 8,
    fontWeight: 600,
    boxShadow: "0 2px 6px rgba(18, 53, 107, 0.2)",
  };

  return (
    <div>
      {/* UC022 A1: 4-Card Elevated KPI Strip */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))",
          gap: 14,
          marginBottom: 18,
        }}
      >
        {[
          {
            label: "Total Conversations",
            value: loading ? "..." : total,
            sub: `${stats.open} active sessions`,
            accent: "#12356b",
            valueColor: "#0f172a",
            subColor: "#15803d",
          },
          {
            label: "Total Messages",
            value: loading ? "..." : totalMsgs,
            sub: `${userMsgs} from citizens`,
            accent: "#1d4ed8",
            valueColor: "#1d4ed8",
            subColor: "#475569",
          },
          {
            label: "Admin Replies",
            value: loading ? "..." : adminReps,
            sub: `${stats.closed} sessions closed`,
            accent: "#15803d",
            valueColor: "#15803d",
            subColor: "#475569",
          },
          {
            label: "Pending Sessions",
            value: loading ? "..." : stats.pending,
            sub: stats.pending > 0 ? "Needs attention" : "All processed",
            accent: stats.pending > 0 ? "#b91c1c" : "#15803d",
            valueColor: stats.pending > 0 ? "#b91c1c" : "#15803d",
            subColor: stats.pending > 0 ? "#b91c1c" : "#15803d",
          },
        ].map((card) => (
          <div
            key={card.label}
            style={{
              background: "#ffffff",
              border: "1px solid #e2e8f0",
              borderTop: `3px solid ${card.accent}`,
              borderRadius: 12,
              padding: "16px 18px",
              boxShadow: "0 1px 3px rgba(15, 23, 42, 0.05)",
            }}
          >
            <div
              style={{
                fontSize: 11,
                fontWeight: 700,
                color: "#64748b",
                textTransform: "uppercase",
                letterSpacing: "0.05em",
                marginBottom: 8,
              }}
            >
              {card.label}
            </div>
            <div
              style={{
                fontSize: 26,
                fontWeight: 700,
                color: card.valueColor,
                lineHeight: 1.15,
                fontVariantNumeric: "tabular-nums",
              }}
            >
              {card.value}
            </div>
            <div
              style={{
                fontSize: 12,
                color: card.subColor,
                marginTop: 6,
                fontWeight: 500,
              }}
            >
              {card.sub}
            </div>
          </div>
        ))}
      </div>

      {/* Row: Common questions + Daily chart */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(360px, 1fr))",
          gap: 16,
          marginBottom: 16,
        }}
      >
        <Card style={cardStyle}>
          <SectionHeader title="Common User Questions" />
          {loading ? (
            <div
              style={{
                height: 180,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                color: "#64748b",
                fontSize: 12,
              }}
            >
              Loading...
            </div>
          ) : questions.length === 0 ? (
            <div
              style={{
                height: 180,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                color: "#64748b",
                fontSize: 12,
              }}
            >
              No data available.
            </div>
          ) : (
            <div
              style={{
                overflowX: "auto",
                border: "1px solid #e2e8f0",
                borderRadius: 10,
              }}
            >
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
                      borderBottom: "1px solid #e2e8f0",
                    }}
                  >
                    {["Topic", "Frequency", "Share"].map((h) => (
                      <th
                        key={h}
                        style={{
                          textAlign: "left",
                          padding: "9px 12px",
                          fontSize: 11,
                          fontWeight: 700,
                          color: "#334155",
                          textTransform: "uppercase",
                          letterSpacing: "0.04em",
                        }}
                      >
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {questions.map((q, i) => (
                    <React.Fragment key={i}>
                      <tr
                        onClick={() =>
                          setExpandedCategory(
                            expandedCategory === q.topic ? null : q.topic,
                          )
                        }
                        style={{
                          borderBottom:
                            expandedCategory === q.topic
                              ? "none"
                              : i < questions.length - 1
                                ? "1px solid #f1f5f9"
                                : "none",
                          cursor: "pointer",
                          background:
                            expandedCategory === q.topic
                              ? "#eff6ff"
                              : "#ffffff",
                        }}
                      >
                        <td
                          style={{
                            padding: "10px 12px",
                            color:
                              expandedCategory === q.topic
                                ? "#12356b"
                                : "#0f172a",
                            fontWeight: expandedCategory === q.topic ? 700 : 500,
                          }}
                        >
                          <span style={{ marginRight: 6, fontSize: 9, color: "#64748b" }}>
                            {expandedCategory === q.topic ? "▼" : "▶"}
                          </span>
                          {q.topic}
                        </td>
                        <td
                          style={{
                            padding: "10px 12px",
                            color: "#334155",
                            fontWeight: 600,
                            fontVariantNumeric: "tabular-nums",
                          }}
                        >
                          {q.count}
                        </td>
                        <td
                          style={{
                            padding: "10px 12px",
                            fontWeight: 700,
                            color: i < 2 ? "#12356b" : "#64748b",
                            fontVariantNumeric: "tabular-nums",
                          }}
                        >
                          {q.pct}
                        </td>
                      </tr>
                      {expandedCategory === q.topic &&
                        q.messages &&
                        q.messages.length > 0 && (
                          <tr>
                            <td
                              colSpan={3}
                              style={{
                                padding: "6px 12px 12px 26px",
                                background: "#eff6ff",
                                borderBottom:
                                  i < questions.length - 1
                                    ? "1px solid #bfdbfe"
                                    : "none",
                              }}
                            >
                              <div
                                style={{
                                  fontSize: 11,
                                  fontWeight: 600,
                                  color: "#475569",
                                  marginBottom: 6,
                                }}
                              >
                                Sample queries in this category:
                              </div>
                              <div
                                style={{
                                  display: "flex",
                                  flexDirection: "column",
                                  gap: 5,
                                }}
                              >
                                {q.messages.map((msg, j) => (
                                  <div
                                    key={j}
                                    style={{
                                      background: "#ffffff",
                                      border: "1px solid #cbd5e1",
                                      borderRadius: 7,
                                      padding: "6px 10px",
                                      fontSize: 11,
                                      color: "#0f172a",
                                    }}
                                  >
                                    {msg}
                                  </div>
                                ))}
                              </div>
                            </td>
                          </tr>
                        )}
                    </React.Fragment>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>

        <Card style={cardStyle}>
          <SectionHeader title="Chatbot Sessions (30 Days)" />
          {loading ? (
            <div
              style={{
                height: 200,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                color: "#64748b",
                fontSize: 12,
              }}
            >
              Loading...
            </div>
          ) : (
            <ResponsiveContainer width="100%" height={200}>
              <BarChart data={daily} barSize={22}>
                <CartesianGrid
                  strokeDasharray="3 3"
                  stroke="#f1f5f9"
                  vertical={false}
                />
                <XAxis
                  dataKey="day"
                  tick={{ fontSize: 11, fill: "#64748b" }}
                  axisLine={{ stroke: "#e2e8f0" }}
                  tickLine={false}
                />
                <YAxis
                  tick={{ fontSize: 11, fill: "#64748b" }}
                  axisLine={{ stroke: "#e2e8f0" }}
                  tickLine={false}
                  allowDecimals={false}
                  width={28}
                />
                <Tooltip
                  contentStyle={{
                    fontSize: 12,
                    borderRadius: 10,
                    border: "1px solid #cbd5e1",
                    boxShadow: "0 4px 12px rgba(15, 23, 42, 0.08)",
                  }}
                  formatter={(v) => [`${v} sessions`]}
                />
                <Bar dataKey="sessions" radius={[4, 4, 0, 0]}>
                  {daily.map((_, i) => (
                    <Cell
                      key={i}
                      fill={
                        i === daily.length - 1
                          ? "#12356b"
                          : DAY_COLORS[i] ?? "#93c5fd"
                      }
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          )}
        </Card>
      </div>

      {/* UC023: Recent chatbot conversations (AI interpreted) */}
      <Card style={{ ...cardStyle, marginBottom: 16 }}>
        <SectionHeader
          title="Recent Chatbot Conversations (AI Interpreted)"
          right={
            <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
              {interpError && (
                <span style={{ fontSize: 11, color: "#991b1b" }}>
                  {interpError}
                </span>
              )}
              <Btn
                primary
                small
                onClick={fetchInterpret}
                style={{
                  ...primaryBtnStyle,
                  opacity: interpLoading ? 0.6 : 1,
                }}
              >
                {interpLoading ? "Loading..." : "Refresh"}
              </Btn>
            </div>
          }
        />
        {!interpRan ? (
          <div
            style={{
              padding: "18px 0",
              textAlign: "center",
              fontSize: 12,
              color: "#64748b",
            }}
          >
            <Btn primary small onClick={fetchInterpret} style={primaryBtnStyle}>
              Load AI Interpretations
            </Btn>
          </div>
        ) : interpLoading ? (
          <div
            style={{
              padding: "18px 0",
              textAlign: "center",
              color: "#64748b",
              fontSize: 12,
            }}
          >
            Processing via Gemini API...
          </div>
        ) : interpreted.length === 0 ? (
          <div
            style={{
              padding: "18px 0",
              textAlign: "center",
              color: "#64748b",
              fontSize: 12,
            }}
          >
            No chatbot data available.
          </div>
        ) : (
          <div
            style={{
              overflowX: "auto",
              border: "1px solid #e2e8f0",
              borderRadius: 10,
            }}
          >
            <table
              style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}
            >
              <thead>
                <tr
                  style={{
                    background: "#f8fafc",
                    borderBottom: "1px solid #e2e8f0",
                  }}
                >
                  {[
                    "User Message",
                    "Bot Response",
                    "Source",
                    "Intent (AI)",
                    "Time",
                  ].map((h) => (
                    <th
                      key={h}
                      style={{
                        textAlign: "left",
                        padding: "9px 12px",
                        fontSize: 11,
                        fontWeight: 700,
                        color: "#334155",
                        textTransform: "uppercase",
                        letterSpacing: "0.04em",
                      }}
                    >
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {interpreted.map((r, i) => {
                  const msg = (r.query || "").toLowerCase();
                  const srcKey =
                    msg.includes("sampah") ||
                    msg.includes("sarap") ||
                    msg.includes("waste")
                      ? "waste"
                      : msg.includes("complaint") || msg.includes("aduan")
                        ? "complaint"
                        : msg.includes("faq") ||
                            msg.includes("how") ||
                            msg.includes("apa")
                          ? "faq"
                          : r.source || "general";
                  return (
                    <tr
                      key={i}
                      style={{
                        borderBottom:
                          i < interpreted.length - 1
                            ? "1px solid #f1f5f9"
                            : "none",
                        background: "#ffffff",
                      }}
                    >
                      <td
                        title={r.query}
                        style={{
                          padding: "10px 12px",
                          color: "#0f172a",
                          fontWeight: 500,
                          maxWidth: 180,
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                          whiteSpace: "nowrap",
                        }}
                      >
                        {r.query}
                      </td>
                      <td
                        title={r.interpreted}
                        style={{
                          padding: "10px 12px",
                          color: "#475569",
                          maxWidth: 220,
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                          whiteSpace: "nowrap",
                        }}
                      >
                        {r.interpreted}
                      </td>
                      <td style={{ padding: "10px 12px" }}>
                        <SourceBadge source={srcKey} />
                      </td>
                      <td style={{ padding: "10px 12px", color: "#334155" }}>
                        {r.intent || "-"}
                      </td>
                      <td
                        style={{
                          padding: "10px 12px",
                          color: "#64748b",
                          whiteSpace: "nowrap",
                        }}
                      >
                        {r.time}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {/* UC024: Categorize user queries using AI */}
      <Card style={{ ...cardStyle, marginBottom: 16 }}>
        <SectionHeader
          title="Categorize User Queries Using AI"
          right={
            <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
              {catError && (
                <span style={{ fontSize: 11, color: "#991b1b" }}>
                  {catError}
                </span>
              )}
              <Btn
                primary
                small
                onClick={fetchCategorize}
                style={{
                  ...primaryBtnStyle,
                  opacity: catLoading ? 0.6 : 1,
                }}
              >
                {catLoading ? "Running..." : "Run Categorization"}
              </Btn>
            </div>
          }
        />
        {!catRan ? (
          <div
            style={{
              padding: "18px 0",
              textAlign: "center",
              color: "#64748b",
              fontSize: 12,
            }}
          >
            Click <strong>"Run Categorization"</strong> to classify user queries
            by topic and type using Gemini AI.
          </div>
        ) : catLoading ? (
          <div
            style={{
              padding: "18px 0",
              textAlign: "center",
              color: "#64748b",
              fontSize: 12,
            }}
          >
            Categorizing via Gemini API...
          </div>
        ) : catRows.length === 0 ? (
          <div
            style={{
              padding: "18px 0",
              textAlign: "center",
              color: "#64748b",
              fontSize: 12,
            }}
          >
            No query data available for categorization.
          </div>
        ) : (
          <div
            style={{
              overflowX: "auto",
              border: "1px solid #e2e8f0",
              borderRadius: 10,
            }}
          >
            <table
              style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}
            >
              <thead>
                <tr
                  style={{
                    background: "#f8fafc",
                    borderBottom: "1px solid #e2e8f0",
                  }}
                >
                  {[
                    "Category",
                    "Queries",
                    "Distribution",
                    "Query Type",
                    "Sample Message",
                  ].map((h) => (
                    <th
                      key={h}
                      style={{
                        textAlign: "left",
                        padding: "9px 12px",
                        fontSize: 11,
                        fontWeight: 700,
                        color: "#334155",
                        textTransform: "uppercase",
                        letterSpacing: "0.04em",
                      }}
                    >
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {catRows.map((r, i) => (
                  <tr
                    key={i}
                    style={{
                      borderBottom:
                        i < catRows.length - 1 ? "1px solid #f1f5f9" : "none",
                      background: "#ffffff",
                    }}
                  >
                    <td
                      style={{
                        padding: "10px 12px",
                        fontWeight: 700,
                        color: "#12356b",
                      }}
                    >
                      {r.topic}
                    </td>
                    <td
                      style={{
                        padding: "10px 12px",
                        color: "#475569",
                        fontVariantNumeric: "tabular-nums",
                      }}
                    >
                      {r.count} {r.count === 1 ? "query" : "queries"}
                    </td>
                    <td style={{ padding: "10px 12px", minWidth: 200 }}>
                      <ProgressBar value={r.count} max={totalCatCount} />
                    </td>
                    <td style={{ padding: "10px 12px" }}>
                      {r.type ? (
                        <TypeBadge type={r.type} />
                      ) : (
                        <span style={{ color: "#94a3b8" }}>-</span>
                      )}
                    </td>
                    <td
                      title={r.sample || "-"}
                      style={{
                        padding: "10px 12px",
                        color: "#475569",
                        maxWidth: 200,
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                        whiteSpace: "nowrap",
                      }}
                    >
                      {r.sample || "-"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {/* Generate FAQ from Conversations */}
      <Card style={cardStyle}>
        <SectionHeader
          title="Generate FAQ from Chatbot Conversations (AI)"
          right={
            <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
              {faqGenError && (
                <span style={{ fontSize: 11, color: "#991b1b" }}>
                  {faqGenError}
                </span>
              )}
              {faqGenResult && (
                <Btn
                  primary
                  small
                  onClick={fetchGenerateFaq}
                  style={{
                    ...primaryBtnStyle,
                    opacity: faqGenLoading ? 0.6 : 1,
                  }}
                >
                  Regenerate
                </Btn>
              )}
              <Btn
                primary
                small
                onClick={fetchGenerateFaq}
                style={{
                  ...primaryBtnStyle,
                  opacity: faqGenLoading ? 0.6 : 1,
                  display: faqGenResult ? "none" : undefined,
                }}
              >
                {faqGenLoading ? "Generating..." : "Generate FAQ Suggestions"}
              </Btn>
            </div>
          }
        />

        {/* Initial state */}
        {!faqGenResult && !faqGenLoading && !faqGenError && !faqSaveResult && (
          <div
            style={{
              padding: "18px 0",
              textAlign: "center",
              color: "#64748b",
              fontSize: 12,
            }}
          >
            Click <strong>"Generate FAQ Suggestions"</strong> so Gemini can
            analyse chatbot conversations and suggest FAQ entries for review.
          </div>
        )}

        {/* Loading */}
        {faqGenLoading && (
          <div
            style={{
              padding: "18px 0",
              textAlign: "center",
              color: "#64748b",
              fontSize: 12,
            }}
          >
            Gemini is analysing conversations...
          </div>
        )}

        {/* Save success */}
        {faqSaveResult && !faqGenResult && (
          <div
            style={{
              padding: "10px 14px",
              background: "#f0fdf4",
              border: "1px solid #bbf7d0",
              borderRadius: 8,
              fontSize: 12,
              color: "#15803d",
              fontWeight: 600,
            }}
          >
            {faqSaveResult}
          </div>
        )}

        {/* Suggestions with checkboxes */}
        {faqGenResult && (
          <div>
            <div
              style={{
                marginBottom: 12,
                padding: "9px 14px",
                background: "#eff6ff",
                border: "1px solid #bfdbfe",
                borderRadius: 8,
                fontSize: 12,
                color: "#1e40af",
              }}
            >
              {faqGenResult.message} Tick the entries you want to save, then
              click <strong>"Save Selected"</strong>.
            </div>

            {/* Select all / deselect all */}
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: 12,
                marginBottom: 10,
                fontSize: 12,
              }}
            >
              <label
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 6,
                  cursor: "pointer",
                  color: "#334155",
                  fontWeight: 600,
                }}
              >
                <input
                  type="checkbox"
                  checked={
                    faqSelected.length ===
                    (faqGenResult.suggestions || []).length
                  }
                  onChange={() => {
                    const all = (faqGenResult.suggestions || []).map(
                      (_, i) => i,
                    );
                    setFaqSelected(
                      faqSelected.length === all.length ? [] : all,
                    );
                  }}
                />
                Select all
              </label>
              <span style={{ color: "#64748b" }}>
                {faqSelected.length} of{" "}
                {(faqGenResult.suggestions || []).length} selected
              </span>
            </div>

            <div
              style={{
                overflowX: "auto",
                border: "1px solid #e2e8f0",
                borderRadius: 10,
              }}
            >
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
                      borderBottom: "1px solid #e2e8f0",
                    }}
                  >
                    {[
                      "",
                      "Category",
                      "Question (EN)",
                      "Question (BM)",
                      "Keywords",
                    ].map((h) => (
                      <th
                        key={h}
                        style={{
                          textAlign: "left",
                          padding: "9px 10px",
                          fontSize: 11,
                          fontWeight: 700,
                          color: "#334155",
                          textTransform: "uppercase",
                          letterSpacing: "0.04em",
                        }}
                      >
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {(faqGenResult.suggestions || []).map((f, i) => (
                    <tr
                      key={i}
                      onClick={() => toggleFaqSelect(i)}
                      style={{
                        borderBottom:
                          i < faqGenResult.suggestions.length - 1
                            ? "1px solid #f1f5f9"
                            : "none",
                        background: faqSelected.includes(i)
                          ? "#f0fdf4"
                          : "#ffffff",
                        cursor: "pointer",
                      }}
                    >
                      <td style={{ padding: "9px 10px", width: 32 }}>
                        <input
                          type="checkbox"
                          checked={faqSelected.includes(i)}
                          onChange={() => toggleFaqSelect(i)}
                          onClick={(e) => e.stopPropagation()}
                        />
                      </td>
                      <td
                        style={{
                          padding: "9px 10px",
                          color: "#12356b",
                          fontWeight: 600,
                          whiteSpace: "nowrap",
                        }}
                      >
                        {f.category}
                        {f.already_exists && (
                          <span
                            style={{
                              marginLeft: 6,
                              fontSize: 9,
                              background: "#fee2e2",
                              color: "#991b1b",
                              borderRadius: 4,
                              padding: "2px 6px",
                              fontWeight: 700,
                            }}
                          >
                            DUPLICATE
                          </span>
                        )}
                      </td>
                      <td
                        style={{
                          padding: "9px 10px",
                          color: f.already_exists ? "#94a3b8" : "#0f172a",
                        }}
                      >
                        {f.question_eng}
                      </td>
                      <td
                        style={{
                          padding: "9px 10px",
                          color: f.already_exists ? "#94a3b8" : "#475569",
                        }}
                      >
                        {f.question_malay}
                      </td>
                      <td
                        style={{
                          padding: "9px 10px",
                          color: "#64748b",
                          fontSize: 11,
                        }}
                      >
                        {f.keywords}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Save button */}
            <div
              style={{
                marginTop: 14,
                display: "flex",
                justifyContent: "flex-end",
                gap: 8,
                alignItems: "center",
              }}
            >
              {faqSaveResult && (
                <span
                  style={{
                    fontSize: 11,
                    color: faqSaveResult.startsWith("Error")
                      ? "#991b1b"
                      : "#15803d",
                  }}
                >
                  {faqSaveResult}
                </span>
              )}
              <Btn
                primary
                small
                onClick={saveSelectedFaq}
                style={{
                  ...primaryBtnStyle,
                  opacity: faqSaveLoading || faqSelected.length === 0 ? 0.5 : 1,
                  pointerEvents: faqSelected.length === 0 ? "none" : undefined,
                }}
              >
                {faqSaveLoading
                  ? "Saving..."
                  : `Save Selected (${faqSelected.length})`}
              </Btn>
            </div>
          </div>
        )}
      </Card>
    </div>
  );
}

export default AdminChatbot;
