import { useState } from "react";
import { Link } from "react-router-dom";
import {
  SparklesIcon,
  ArrowPathIcon,
  ExclamationTriangleIcon,
  ChevronDownIcon,
  ChevronUpIcon,
} from "@heroicons/react/24/outline";

/* ---------------------------------------------------------------
 | Urgency badge (also used in the admin inbox list)
 * ------------------------------------------------------------- */
const URGENCY_STYLES = {
  High: "bg-red-100 text-red-700 border-red-200",
  Medium: "bg-amber-100 text-amber-800 border-amber-200",
  Low: "bg-green-100 text-green-700 border-green-200",
};

export function UrgencyBadge({ urgency, size = "sm" }) {
  if (!urgency) return null;
  const pad = size === "xs" ? "px-1.5 py-0 text-[10px]" : "px-2 py-0.5 text-xs";
  return (
    <span
      className={`inline-flex items-center rounded-full border font-semibold whitespace-nowrap ${pad} ${
        URGENCY_STYLES[urgency] || "bg-gray-100 text-gray-600 border-gray-200"
      }`}
    >
      {urgency}
    </span>
  );
}

const COMPLAINT_STATUS_STYLES = {
  Pending: "bg-amber-50 text-amber-700",
  "In Progress": "bg-blue-50 text-blue-700",
  Resolved: "bg-green-50 text-green-700",
  Rejected: "bg-red-50 text-red-700",
};

function Field({ label, children }) {
  return (
    <div>
      <div className="text-[11px] font-semibold uppercase tracking-wide text-gray-400">{label}</div>
      <div className="text-sm text-gray-800 mt-0.5">{children}</div>
    </div>
  );
}

const formatDateTime = (value) =>
  value
    ? new Date(value).toLocaleString("en-MY", {
        day: "2-digit",
        month: "short",
        hour: "2-digit",
        minute: "2-digit",
      })
    : "";

/* ---------------------------------------------------------------
 | AI Escalation Insight panel (admin live-agent page)
 |   - Enquiry classification : type, category, urgency (+ reason)
 |   - Information extraction : reference, location, date, request
 |   - Conversation summary   : summary + suggested next step
 |   - AI chatbot transcript before the hand-off
 * ------------------------------------------------------------- */
function EscalationInsightPanel({ insight, transcript = [], loading, analysing, onAnalyse }) {
  const [showTranscript, setShowTranscript] = useState(false);

  const extracted = insight?.extracted || {};
  const hasExtracted =
    extracted.complaint_reference ||
    extracted.location ||
    extracted.incident_date ||
    extracted.requested_action ||
    (extracted.key_details || []).length > 0;

  const chatbotMessageCount = transcript.reduce((n, s) => n + (s.messages?.length || 0), 0);

  return (
    <aside className="w-80 2xl:w-96 flex-shrink-0 bg-white border-l flex flex-col min-h-0">
      {/* Header */}
      <div className="p-4 border-b flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <SparklesIcon className="w-5 h-5 text-indigo-600" />
          <div>
            <h3 className="font-bold text-gray-900 leading-tight">AI Escalation Insight</h3>
            <p className="text-[11px] text-gray-500">
              {insight?.analysed_at
                ? `Analysed ${formatDateTime(insight.analysed_at)}`
                : "Not analysed yet"}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => onAnalyse(true)}
          disabled={analysing}
          className="inline-flex items-center gap-1 text-xs font-medium text-indigo-700 bg-indigo-50 hover:bg-indigo-100 disabled:opacity-60 px-2.5 py-1.5 rounded-lg"
          title="Ask the AI to analyse this conversation again"
        >
          <ArrowPathIcon className={`w-4 h-4 ${analysing ? "animate-spin" : ""}`} />
          {analysing ? "Analysing…" : "Re-analyse"}
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-4 space-y-5">
        {loading && !insight && <p className="text-sm text-gray-500">Loading insight…</p>}

        {!loading && !insight && !analysing && (
          <div className="text-sm text-gray-500">
            No AI analysis yet. It is generated automatically when the citizen writes, or press{" "}
            <span className="font-medium">Re-analyse</span>.
          </div>
        )}

        {insight?.error && (
          <div className="flex gap-2 text-xs bg-amber-50 text-amber-800 border border-amber-200 rounded-lg p-2.5">
            <ExclamationTriangleIcon className="w-4 h-4 flex-shrink-0" />
            <span>
              {insight.error}
              {insight.status === "stale" && " Showing the previous analysis."}
            </span>
          </div>
        )}

        {insight && insight.summary && (
          <>
            {/* 1. Classification */}
            <section className="space-y-3">
              <div className="flex flex-wrap items-center gap-2">
                <UrgencyBadge urgency={insight.urgency} />
                <span className="text-xs bg-indigo-50 text-indigo-700 px-2 py-0.5 rounded-full font-medium">
                  {insight.enquiry_type}
                </span>
                <span className="text-xs bg-gray-100 text-gray-700 px-2 py-0.5 rounded-full">
                  {insight.category}
                </span>
                {insight.language && (
                  <span className="text-xs text-gray-400">{insight.language}</span>
                )}
              </div>
              {insight.urgency_reason && (
                <p className="text-xs text-gray-500 italic">Urgency: {insight.urgency_reason}</p>
              )}
            </section>

            {/* 3. Summary */}
            <section className="space-y-3">
              <Field label="Summary">
                <p className="leading-relaxed">{insight.summary}</p>
              </Field>
              {insight.suggested_next_step && (
                <div className="bg-indigo-50 border border-indigo-100 rounded-lg p-3">
                  <div className="text-[11px] font-semibold uppercase tracking-wide text-indigo-500">
                    Suggested next step
                  </div>
                  <p className="text-sm text-indigo-900 mt-0.5">{insight.suggested_next_step}</p>
                </div>
              )}
            </section>

            {/* 2. Extracted information */}
            <section className="space-y-3">
              <h4 className="text-sm font-semibold text-gray-900 border-b pb-1">Extracted details</h4>

              {!hasExtracted && (
                <p className="text-sm text-gray-400">No specific details mentioned yet.</p>
              )}

              {insight.related_complaint ? (
                <Field label="Related complaint">
                  <Link
                    to={`/admin/complaints/${insight.related_complaint.id}`}
                    className="block border rounded-lg p-2.5 hover:bg-gray-50"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-xs text-blue-700">
                        {insight.related_complaint.record_id}
                      </span>
                      <span
                        className={`text-[11px] px-2 py-0.5 rounded-full font-medium ${
                          COMPLAINT_STATUS_STYLES[insight.related_complaint.status] ||
                          "bg-gray-100 text-gray-600"
                        }`}
                      >
                        {insight.related_complaint.status}
                      </span>
                    </div>
                    <div className="text-sm font-medium mt-1">{insight.related_complaint.title}</div>
                    <div className="text-xs text-gray-500">
                      {insight.related_complaint.category} · {insight.related_complaint.location}
                    </div>
                  </Link>
                </Field>
              ) : (
                extracted.complaint_reference && (
                  <Field label="Complaint reference">
                    <span className="font-mono">{extracted.complaint_reference}</span>
                    <span className="text-xs text-gray-400"> (not found for this citizen)</span>
                  </Field>
                )
              )}

              {extracted.location && <Field label="Location">{extracted.location}</Field>}
              {extracted.incident_date && <Field label="Date mentioned">{extracted.incident_date}</Field>}
              {extracted.requested_action && (
                <Field label="Citizen is asking for">{extracted.requested_action}</Field>
              )}
              {(extracted.key_details || []).length > 0 && (
                <Field label="Key details">
                  <ul className="list-disc pl-4 space-y-0.5">
                    {extracted.key_details.map((d, i) => (
                      <li key={i}>{d}</li>
                    ))}
                  </ul>
                </Field>
              )}
            </section>
          </>
        )}

        {/* AI chatbot conversation before hand-off */}
        <section>
          <button
            type="button"
            onClick={() => setShowTranscript((v) => !v)}
            className="w-full flex items-center justify-between text-sm font-semibold text-gray-900 border-b pb-1"
          >
            <span>
              AI chatbot history before hand-off{" "}
              <span className="font-normal text-gray-400">({chatbotMessageCount})</span>
            </span>
            {showTranscript ? (
              <ChevronUpIcon className="w-4 h-4" />
            ) : (
              <ChevronDownIcon className="w-4 h-4" />
            )}
          </button>

          {showTranscript && (
            <div className="mt-3 space-y-4">
              {transcript.length === 0 && (
                <p className="text-sm text-gray-400">
                  The citizen came straight to the live chat (no AI chatbot conversation).
                </p>
              )}
              {transcript.map((session, si) => (
                <div key={si} className="space-y-2">
                  <div className="text-[11px] text-gray-400">
                    Handed over {formatDateTime(session.received_at)}
                  </div>
                  {session.messages.map((m, mi) => (
                    <div
                      key={mi}
                      className={`text-xs rounded-lg px-2.5 py-1.5 ${
                        m.sender === "user"
                          ? "bg-blue-50 text-blue-900 ml-6"
                          : "bg-gray-100 text-gray-700 mr-6"
                      }`}
                    >
                      <span className="font-semibold">
                        {m.sender === "user" ? "Citizen" : "AI Chatbot"}:
                      </span>{" "}
                      {m.text}
                    </div>
                  ))}
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </aside>
  );
}

export default EscalationInsightPanel;
