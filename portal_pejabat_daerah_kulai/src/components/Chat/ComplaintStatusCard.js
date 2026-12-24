import React from "react";
import { useTranslation } from "../../lang/i18n";

const STATUS = {
  Pending: { key: "pending", style: "bg-amber-100 text-amber-800" },
  "In Progress": { key: "in_progress", style: "bg-blue-100 text-blue-800" },
  Resolved: { key: "resolved", style: "bg-green-100 text-green-800" },
  Rejected: { key: "rejected", style: "bg-red-100 text-red-800" },
};

/** A complaint the AI agent looked up, shown under its reply. */
function ComplaintStatusCard({ complaint }) {
  const { t } = useTranslation();
  const status = STATUS[complaint.status];

  return (
    <div className="mt-3 border border-gray-200 rounded-lg p-3 bg-gray-50 text-gray-900 text-sm">
      <div className="flex items-start justify-between gap-2">
        <span className="font-semibold break-words min-w-0">{complaint.title}</span>
        <span
          className={`text-xs font-medium px-2 py-0.5 rounded-full whitespace-nowrap ${
            status?.style || "bg-gray-100 text-gray-700"
          }`}
        >
          {status ? t(status.key, complaint.status) : complaint.status}
        </span>
      </div>
      <div className="font-mono text-xs text-gray-500 mt-1">{complaint.record_id}</div>
      <div className="text-xs text-gray-600 mt-1">
        {[complaint.category, complaint.location, complaint.submitted_on].filter(Boolean).join(" · ")}
      </div>
      {complaint.latest_admin_reply && (
        <div className="mt-2 pt-2 border-t border-gray-200 text-xs break-words">
          <span className="font-semibold">{t("latest-admin-reply", "Latest admin reply")}:</span>{" "}
          {complaint.latest_admin_reply}
        </div>
      )}
    </div>
  );
}

export default ComplaintStatusCard;
