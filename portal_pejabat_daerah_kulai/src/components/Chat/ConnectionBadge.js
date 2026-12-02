import React from "react";

/** Small pill showing the WebSocket connection state. */
function ConnectionBadge({ state, t }) {
  const live = state === "connected";
  const connecting = state === "connecting" || state === "initialized";

  const label = live
    ? t("realtime-live", "Live")
    : connecting
    ? t("realtime-connecting", "Connecting…")
    : t("realtime-offline", "Offline");

  const color = live
    ? "bg-green-50 text-green-700 border-green-200"
    : connecting
    ? "bg-yellow-50 text-yellow-700 border-yellow-200"
    : "bg-red-50 text-red-700 border-red-200";

  const dot = live ? "bg-green-500" : connecting ? "bg-yellow-500" : "bg-red-500";

  return (
    <span
      className={`inline-flex items-center gap-1.5 text-xs font-medium px-2.5 py-1 rounded-full border whitespace-nowrap ${color}`}
      title={`WebSocket: ${state}`}
    >
      <span className={`w-2 h-2 rounded-full ${dot} ${live ? "animate-pulse" : ""}`} />
      {label}
    </span>
  );
}

export default ConnectionBadge;
