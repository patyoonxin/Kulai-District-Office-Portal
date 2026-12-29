import React, { useState, useEffect, useRef, useCallback } from "react";
import { useNavigate } from "react-router-dom";
import { BellIcon } from "@heroicons/react/24/outline";
import { notificationAPI } from "../../services/api";
import { useTranslation } from "../../lang/i18n";

const POLL_MS = 30000;

/**
 * ADP2 V2 — UC034 View Notifications.
 *
 * Bell icon for the user navigation bar. Shows an unread counter, lists the
 * user's complaint notifications (stored in the database, so they survive
 * refresh/logout), and opens the related complaint when one is clicked.
 * All data comes from /api/notifications, scoped to the logged-in user.
 */
function NotificationBell() {
  const navigate = useNavigate();
  const { t, lang } = useTranslation();
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState([]);
  const [unread, setUnread] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const wrapperRef = useRef(null);
  const stoppedRef = useRef(false); // stop polling after a 401 (logged out / invalid token)

  const load = useCallback(async () => {
    if (stoppedRef.current || !localStorage.getItem("authToken")) return;
    try {
      const res = await notificationAPI.list(20);
      setItems(res.data.notifications || []);
      setUnread(res.data.unread_count || 0);
      setError("");
    } catch (e) {
      if (e.status === 401) stoppedRef.current = true;
      setError(t("notifications_load_error", "Unable to load notifications."));
    }
  }, [t]);

  // Initial load, periodic refresh, and refresh when the tab regains focus.
  useEffect(() => {
    load();
    const timer = setInterval(load, POLL_MS);
    const onFocus = () => load();
    window.addEventListener("focus", onFocus);
    return () => {
      clearInterval(timer);
      window.removeEventListener("focus", onFocus);
    };
  }, [load]);

  // Close the panel on outside click / Escape.
  useEffect(() => {
    if (!open) return undefined;
    const onClick = (e) => {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target)) setOpen(false);
    };
    const onKey = (e) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", onClick);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onClick);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const toggle = async () => {
    const next = !open;
    setOpen(next);
    if (next) {
      setLoading(true);
      await load();
      setLoading(false);
    }
  };

  const openNotification = async (n) => {
    setOpen(false);
    if (!n.read_at) {
      // Optimistic update, then persist.
      setItems((prev) => prev.map((x) => (x.id === n.id ? { ...x, read_at: new Date().toISOString() } : x)));
      setUnread((c) => Math.max(0, c - 1));
      try {
        const res = await notificationAPI.markAsRead(n.id);
        setUnread(res.data.unread_count ?? 0);
      } catch {
        load(); // resync with the server
      }
    }
    if (n.data?.complaint_id) {
      navigate(`/complaints?open=${n.data.complaint_id}`);
    }
  };

  const markAll = async () => {
    try {
      await notificationAPI.markAllAsRead();
      setItems((prev) => prev.map((x) => ({ ...x, read_at: x.read_at || new Date().toISOString() })));
      setUnread(0);
    } catch {
      load();
    }
  };

  const messageOf = (n) =>
    (lang === "ms" ? n.data?.message_ms : n.data?.message) || n.data?.message || "";

  return (
    <div className="relative" ref={wrapperRef}>
      <button
        type="button"
        onClick={toggle}
        aria-label={`${t("notifications", "Notifications")}${unread ? ` (${unread})` : ""}`}
        aria-haspopup="true"
        aria-expanded={open}
        className="relative p-2 text-gray-700 hover:text-blue-600 hover:bg-blue-50 rounded-lg transition-all duration-200"
      >
        <BellIcon className="w-6 h-6" />
        {unread > 0 && (
          <span className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] px-1 rounded-full bg-red-600 text-white text-[10px] font-bold leading-[18px] text-center">
            {unread > 99 ? "99+" : unread}
          </span>
        )}
      </button>

      {open && (
        <div
          role="menu"
          className="absolute right-0 mt-2 w-80 max-w-[calc(100vw-2rem)] bg-white border border-gray-200 rounded-lg shadow-lg z-50 overflow-hidden"
        >
          <div className="flex items-center justify-between px-4 py-3 border-b border-gray-100">
            <span className="text-sm font-semibold text-gray-900">
              {t("notifications", "Notifications")}
            </span>
            {unread > 0 && (
              <button
                type="button"
                onClick={markAll}
                className="text-xs font-medium text-blue-600 hover:text-blue-800"
              >
                {t("mark_all_read", "Mark all as read")}
              </button>
            )}
          </div>

          <div className="max-h-96 overflow-y-auto">
            {loading && items.length === 0 ? (
              <p className="px-4 py-6 text-sm text-center text-gray-500">{t("loading", "Loading...")}</p>
            ) : error && items.length === 0 ? (
              <p className="px-4 py-6 text-sm text-center text-red-600">{error}</p>
            ) : items.length === 0 ? (
              <p className="px-4 py-6 text-sm text-center text-gray-500">
                {t("no_notifications", "No notifications yet.")}
              </p>
            ) : (
              items.map((n) => (
                <button
                  key={n.id}
                  type="button"
                  role="menuitem"
                  onClick={() => openNotification(n)}
                  className={`w-full text-left px-4 py-3 border-b border-gray-50 flex gap-3 items-start transition-colors hover:bg-gray-50 ${
                    n.read_at ? "bg-white" : "bg-blue-50"
                  }`}
                >
                  <span
                    aria-hidden="true"
                    className={`mt-1.5 w-2 h-2 rounded-full flex-shrink-0 ${n.read_at ? "bg-transparent" : "bg-blue-600"}`}
                  />
                  <span className="min-w-0">
                    <span className={`block text-sm ${n.read_at ? "text-gray-700" : "text-gray-900 font-semibold"}`}>
                      {messageOf(n)}
                    </span>
                    {n.data?.title && (
                      <span className="block text-xs text-gray-500 truncate mt-0.5">{n.data.title}</span>
                    )}
                    <span className="block text-xs text-gray-400 mt-0.5">
                      {n.data?.record_id && <>#{n.data.record_id} · </>}
                      {new Date(n.created_at).toLocaleString()}
                    </span>
                  </span>
                </button>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export default NotificationBell;
