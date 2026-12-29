import React, { useState, useEffect, useCallback } from "react";
import { useNavigate } from "react-router-dom";
import {
  LineChart,
  Line,
  PieChart,
  Pie,
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from "recharts";
import {
  Card,
  SectionHeader,
  StatusBadge,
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

const CATEGORY_COLORS = [
  "#1a4fa0",
  "#639922",
  "#ba7517",
  "#d4537e",
  "#888780",
  "#e24b4a",
  "#534ab7",
];

function AdminDashboard() {
  const navigate = useNavigate();

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [complaints, setComplaints] = useState([]);
  const [monthlyBreakdown, setMonthlyBreakdown] = useState([]);
  const [chatSessions, setChatSessions] = useState([]);

  // ── UC026: Fetch real stats from API ─────────────────────────────────────
  const fetchStats = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [compRes, chatRes] = await Promise.allSettled([
        fetch(`${API_BASE}/admin/analytics/generate?type=monthly`, {
          headers: getAuthHeaders(),
        }),
        fetch(`${API_BASE}/conversations`, {
          headers: getAuthHeaders(),
        }),
      ]);

      // Complaints data
      if (compRes.status === "fulfilled" && compRes.value.ok) {
        const data = await compRes.value.json();
        setComplaints(data.rows || []);
        if (data.monthly_breakdown) setMonthlyBreakdown(data.monthly_breakdown);
      } else {
        // Fallback to complaints endpoint
        const res2 = await fetch(
          `${API_BASE}/admin/complaints?page=1&per_page=100`,
          { headers: getAuthHeaders() },
        );
        const data2 = await res2.json();
        setComplaints(Array.isArray(data2) ? data2 : data2.data || []);
      }

      // Chat sessions
      if (chatRes.status === "fulfilled" && chatRes.value.ok) {
        const chatData = await chatRes.value.json();
        setChatSessions(Array.isArray(chatData) ? chatData : []);
      }
    } catch {
      setError("Failed to load statistics. Please refresh.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchStats();
  }, [fetchStats]);

  // ── UC026: Derived statistics ─────────────────────────────────────────────
  const total = complaints.length;
  const resolved = complaints.filter((c) => c.status === "Resolved").length;
  const pending = complaints.filter((c) => c.status === "Pending").length;
  const inProgress = complaints.filter(
    (c) => c.status === "In Progress",
  ).length;
  const resRate = total > 0 ? ((resolved / total) * 100).toFixed(1) : "0";

  // UC026 A1: Chatbot summaries
  const totalChatSessions = chatSessions.length;
  const openSessions = chatSessions.filter((s) => s.status === "open").length;

  // UC026 A2: Complaint summaries by category
  const categoryMap = complaints.reduce((acc, c) => {
    acc[c.category] = (acc[c.category] || 0) + 1;
    return acc;
  }, {});
  const categoryData = Object.entries(categoryMap)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([name, value], i) => ({ name, value, color: CATEGORY_COLORS[i] }));
  const categoryTotal = categoryData.reduce((s, c) => s + c.value, 0);

  // UC026 A3: Monthly trend — use monthly_breakdown from API
  const trendData =
    monthlyBreakdown.length > 0
      ? monthlyBreakdown.slice(-6).map((d) => ({
          month: d.month ? d.month.split(" ")[0] : "",
          received: d.received ?? d.count ?? 0,
          resolved: d.resolved ?? 0,
        }))
      : Array.from({ length: 6 }, (_, i) => {
          const now = new Date();
          const d = new Date(now.getFullYear(), now.getMonth() - (5 - i), 1);
          return {
            month: d.toLocaleString("en-MY", { month: "short" }),
            received: 0,
            resolved: 0,
          };
        });

  // Recent complaints (latest 5)
  const recentComplaints = [...complaints]
    .sort((a, b) => new Date(b.created_at) - new Date(a.created_at))
    .slice(0, 5);

  return (
    <div>
      {/* UC026 A5: Error banner */}
      {error && (
        <div
          style={{
            background: "#fcebeb",
            border: "1px solid #f5c6c6",
            borderRadius: 8,
            padding: "10px 16px",
            marginBottom: 16,
            fontSize: 12,
            color: "#a32d2d",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
          }}
        >
          <span>⚠ {error}</span>
          <Btn small onClick={fetchStats}>
            Refresh
          </Btn>
        </div>
      )}

      {/* UC026: Elevated 4-Card KPI Strip */}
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
            label: "Total Complaints",
            value: loading ? "..." : total,
            sub:
              total === 0 ? "No data available yet." : `${inProgress} in progress`,
            accent: "#12356b",
            valueColor: "#0f172a",
            subColor: "#475569",
          },
          {
            label: "Resolved",
            value: loading ? "..." : resolved,
            sub: loading ? "" : `${resRate}% resolution rate`,
            accent: "#15803d",
            valueColor: "#15803d",
            subColor: "#15803d",
          },
          {
            label: "Unprocessed",
            value: loading ? "..." : pending,
            sub: pending > 0 ? "Needs attention" : "All processed",
            accent: pending > 0 ? "#b91c1c" : "#15803d",
            valueColor: pending > 0 ? "#b91c1c" : "#15803d",
            subColor: pending > 0 ? "#b91c1c" : "#15803d",
          },
          {
            label: "Chatbot Sessions",
            value: loading ? "..." : totalChatSessions,
            sub: `${openSessions} active sessions`,
            accent: "#1d4ed8",
            valueColor: "#1d4ed8",
            subColor: "#475569",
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

      {/* Row 1: Trend chart + Category breakdown */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(360px, 1fr))",
          gap: 16,
          marginBottom: 16,
        }}
      >
        {/* UC026 A3: Trend chart */}
        <Card
          style={{
            borderRadius: 14,
            border: "1px solid #e2e8f0",
            boxShadow: "0 1px 3px rgba(15, 23, 42, 0.05)",
          }}
        >
          <SectionHeader
            title="Complaint Trend (6 Months)"
            right={
              <div
                style={{
                  display: "flex",
                  gap: 12,
                  fontSize: 11,
                  fontWeight: 600,
                  color: "#475569",
                }}
              >
                <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
                  <span
                    style={{
                      width: 9,
                      height: 9,
                      borderRadius: 2,
                      background: "#12356b",
                      display: "inline-block",
                    }}
                  />
                  Received
                </span>
                <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
                  <span
                    style={{
                      width: 9,
                      height: 9,
                      borderRadius: 2,
                      background: "#10b981",
                      display: "inline-block",
                    }}
                  />
                  Resolved
                </span>
              </div>
            }
          />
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
              <LineChart data={trendData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
                <XAxis
                  dataKey="month"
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
                />
                <Line
                  type="monotone"
                  dataKey="received"
                  name="Received"
                  stroke="#12356b"
                  strokeWidth={2.5}
                  dot={{ r: 3.5, fill: "#12356b" }}
                />
                <Line
                  type="monotone"
                  dataKey="resolved"
                  name="Resolved"
                  stroke="#10b981"
                  strokeWidth={2.5}
                  dot={{ r: 3.5, fill: "#10b981" }}
                />
              </LineChart>
            </ResponsiveContainer>
          )}
        </Card>

        {/* UC026 A2: Category breakdown */}
        <Card
          style={{
            borderRadius: 14,
            border: "1px solid #e2e8f0",
            boxShadow: "0 1px 3px rgba(15, 23, 42, 0.05)",
          }}
        >
          <SectionHeader title="Complaints by Category" />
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
          ) : categoryData.length === 0 ? (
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
              No data available yet.
            </div>
          ) : (
            <div style={{ display: "flex", alignItems: "center", gap: 22 }}>
              <div style={{ position: "relative", flexShrink: 0 }}>
                <PieChart width={144} height={144}>
                  <Pie
                    data={categoryData}
                    cx={68}
                    cy={68}
                    innerRadius={44}
                    outerRadius={66}
                    dataKey="value"
                    strokeWidth={2}
                    stroke="#ffffff"
                  >
                    {categoryData.map((entry, i) => (
                      <Cell key={i} fill={entry.color} />
                    ))}
                  </Pie>
                  <Tooltip
                    contentStyle={{
                      fontSize: 12,
                      borderRadius: 10,
                      border: "1px solid #cbd5e1",
                      boxShadow: "0 4px 12px rgba(15, 23, 42, 0.08)",
                    }}
                    formatter={(v) => [`${v} ${v === 1 ? "complaint" : "complaints"}`]}
                  />
                </PieChart>
                <div
                  style={{
                    position: "absolute",
                    inset: 0,
                    display: "flex",
                    flexDirection: "column",
                    alignItems: "center",
                    justifyContent: "center",
                    pointerEvents: "none",
                    paddingRight: 8,
                    paddingBottom: 8,
                  }}
                >
                  <span
                    style={{
                      fontSize: 18,
                      fontWeight: 700,
                      color: "#0f172a",
                      lineHeight: 1.1,
                      fontVariantNumeric: "tabular-nums",
                    }}
                  >
                    {categoryTotal}
                  </span>
                  <span style={{ fontSize: 10, color: "#64748b", fontWeight: 600 }}>
                    Total
                  </span>
                </div>
              </div>
              <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: 11 }}>
                {categoryData.map((c) => {
                  const pct =
                    categoryTotal > 0
                      ? Math.round((c.value / categoryTotal) * 100)
                      : 0;
                  return (
                    <div key={c.name}>
                      <div
                        style={{
                          display: "flex",
                          justifyContent: "space-between",
                          alignItems: "center",
                          marginBottom: 5,
                          fontSize: 12,
                        }}
                      >
                        <span
                          style={{
                            display: "inline-flex",
                            alignItems: "center",
                            gap: 7,
                            fontWeight: 600,
                            color: "#0f172a",
                          }}
                        >
                          <span
                            style={{
                              width: 8,
                              height: 8,
                              borderRadius: "50%",
                              background: c.color,
                              display: "inline-block",
                              flexShrink: 0,
                            }}
                          />
                          {c.name}
                        </span>
                        <span
                          style={{
                            fontWeight: 700,
                            color: "#334155",
                            fontVariantNumeric: "tabular-nums",
                          }}
                        >
                          {pct}%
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
                            height: "100%",
                            width: `${pct}%`,
                            background: c.color,
                            borderRadius: 999,
                          }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </Card>
      </div>

      {/* Row 2: Chatbot summary + Recent complaints */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(360px, 1fr))",
          gap: 16,
        }}
      >
        {/* UC026 A1: Chatbot summaries */}
        <Card
          style={{
            borderRadius: 14,
            border: "1px solid #e2e8f0",
            boxShadow: "0 1px 3px rgba(15, 23, 42, 0.05)",
          }}
        >
          <SectionHeader title="Chatbot Summary" />
          {loading ? (
            <div
              style={{
                color: "#64748b",
                fontSize: 12,
                padding: "20px 0",
                textAlign: "center",
              }}
            >
              Loading...
            </div>
          ) : (
            <>
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "1fr 1fr",
                  gap: 10,
                  marginBottom: 16,
                }}
              >
                {[
                  {
                    label: "Total Sessions",
                    value: totalChatSessions,
                    color: "#12356b",
                    bg: "#f8fafc",
                  },
                  {
                    label: "Active Sessions",
                    value: openSessions,
                    color: "#15803d",
                    bg: "#f0fdf4",
                  },
                  {
                    label: "Closed Sessions",
                    value: chatSessions.filter((s) => s.status === "closed")
                      .length,
                    color: "#475569",
                    bg: "#f8fafc",
                  },
                  {
                    label: "Pending Sessions",
                    value: chatSessions.filter((s) => s.status === "pending")
                      .length,
                    color: "#b45309",
                    bg: "#fffbeb",
                  },
                ].map((s) => (
                  <div
                    key={s.label}
                    style={{
                      background: s.bg,
                      border: "1px solid #e2e8f0",
                      borderLeft: `3px solid ${s.color}`,
                      borderRadius: 10,
                      padding: "11px 14px",
                    }}
                  >
                    <div
                      style={{
                        fontSize: 20,
                        fontWeight: 700,
                        color: s.color,
                        lineHeight: 1.15,
                        fontVariantNumeric: "tabular-nums",
                      }}
                    >
                      {s.value}
                    </div>
                    <div
                      style={{
                        fontSize: 11,
                        fontWeight: 600,
                        color: "#64748b",
                        marginTop: 3,
                      }}
                    >
                      {s.label}
                    </div>
                  </div>
                ))}
              </div>

              {/* Chat list with last update */}
              {chatSessions.length === 0 ? (
                <div
                  style={{
                    fontSize: 12,
                    color: "#64748b",
                    textAlign: "center",
                    padding: "8px 0",
                  }}
                >
                  No data available yet.
                </div>
              ) : (
                <div style={{ borderTop: "1px solid #e2e8f0", paddingTop: 12 }}>
                  <div
                    style={{
                      fontSize: 11,
                      fontWeight: 700,
                      color: "#475569",
                      textTransform: "uppercase",
                      letterSpacing: "0.04em",
                      marginBottom: 10,
                    }}
                  >
                    Recent Chat Sessions
                  </div>
                  <div
                    style={{
                      display: "flex",
                      flexDirection: "column",
                      gap: 7,
                      maxHeight: 175,
                      overflowY: "auto",
                      paddingRight: 2,
                    }}
                  >
                    {chatSessions.slice(0, 5).map((s, i) => {
                      const statusLabel = s.status
                        ? s.status.charAt(0).toUpperCase() + s.status.slice(1)
                        : "Closed";
                      return (
                        <div
                          key={i}
                          style={{
                            display: "flex",
                            justifyContent: "space-between",
                            alignItems: "center",
                            padding: "8px 12px",
                            background: "#f8fafc",
                            border: "1px solid #f1f5f9",
                            borderRadius: 9,
                          }}
                        >
                          <div
                            style={{
                              display: "flex",
                              alignItems: "center",
                              gap: 10,
                            }}
                          >
                            <div
                              style={{
                                width: 30,
                                height: 30,
                                borderRadius: "50%",
                                background: "#eff6ff",
                                border: "1px solid #bfdbfe",
                                display: "flex",
                                alignItems: "center",
                                justifyContent: "center",
                                fontSize: 11,
                                fontWeight: 700,
                                color: "#12356b",
                                flexShrink: 0,
                              }}
                            >
                              {(s.user?.name || "U").charAt(0).toUpperCase()}
                            </div>
                            <div>
                              <div
                                style={{
                                  fontSize: 12,
                                  fontWeight: 600,
                                  color: "#0f172a",
                                }}
                              >
                                {s.user?.name || "User"}
                              </div>
                              <div style={{ fontSize: 11, color: "#64748b" }}>
                                {s.updated_at
                                  ? new Date(s.updated_at).toLocaleString(
                                      "en-MY",
                                      {
                                        day: "2-digit",
                                        month: "short",
                                        hour: "2-digit",
                                        minute: "2-digit",
                                      },
                                    )
                                  : "-"}
                              </div>
                            </div>
                          </div>
                          <span
                            style={{
                              fontSize: 11,
                              padding: "2px 9px",
                              borderRadius: 999,
                              fontWeight: 600,
                              background:
                                s.status === "open"
                                  ? "#dbeafe"
                                  : s.status === "pending"
                                    ? "#fef3c7"
                                    : "#f1f5f9",
                              color:
                                s.status === "open"
                                  ? "#1d4ed8"
                                  : s.status === "pending"
                                    ? "#b45309"
                                    : "#475569",
                            }}
                          >
                            {statusLabel}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </>
          )}
        </Card>

        {/* UC026 A2: Recent complaints */}
        <Card
          style={{
            borderRadius: 14,
            border: "1px solid #e2e8f0",
            boxShadow: "0 1px 3px rgba(15, 23, 42, 0.05)",
          }}
        >
          <SectionHeader
            title="Recent Complaints"
            right={
              <Btn
                small
                onClick={() => navigate("/admin/complaints")}
                style={{
                  borderRadius: 8,
                  background: "#ffffff",
                  border: "1px solid #cbd5e1",
                  color: "#12356b",
                  fontWeight: 600,
                }}
              >
                View all
              </Btn>
            }
          />
          {loading ? (
            <div
              style={{
                color: "#64748b",
                fontSize: 12,
                padding: "20px 0",
                textAlign: "center",
              }}
            >
              Loading...
            </div>
          ) : recentComplaints.length === 0 ? (
            <div
              style={{
                color: "#64748b",
                fontSize: 12,
                padding: "20px 0",
                textAlign: "center",
              }}
            >
              No data available yet.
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
                    {["Title", "Category", "Status"].map((h) => (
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
                  {recentComplaints.map((c, i) => (
                    <tr
                      key={i}
                      onClick={() => navigate("/admin/complaints")}
                      style={{
                        borderBottom:
                          i < recentComplaints.length - 1
                            ? "1px solid #f1f5f9"
                            : "none",
                        background: "#ffffff",
                        cursor: "pointer",
                      }}
                      onMouseEnter={(e) => {
                        e.currentTarget.style.background = "#f8fafc";
                      }}
                      onMouseLeave={(e) => {
                        e.currentTarget.style.background = "#ffffff";
                      }}
                    >
                      <td
                        title={c.title}
                        style={{
                          padding: "11px 12px",
                          color: "#0f172a",
                          fontWeight: 500,
                          maxWidth: 220,
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                          whiteSpace: "nowrap",
                        }}
                      >
                        {c.title}
                      </td>
                      <td
                        style={{
                          padding: "11px 12px",
                          color: "#475569",
                          whiteSpace: "nowrap",
                        }}
                      >
                        {c.category}
                      </td>
                      <td style={{ padding: "11px 12px", whiteSpace: "nowrap" }}>
                        <StatusBadge status={c.status} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}

export default AdminDashboard;
