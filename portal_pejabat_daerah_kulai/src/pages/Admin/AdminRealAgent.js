import React, { useState, useEffect, useRef, useCallback, useMemo } from "react";
import { SparklesIcon } from "@heroicons/react/24/outline";
import { adminChatAPI, escalationAPI } from "../../services/api";
import { getEcho } from "../../services/echo";
import useRealtimeChat from "../../hooks/useRealtimeChat";
import ConnectionBadge from "../../components/Chat/ConnectionBadge";
import EscalationInsightPanel, { UrgencyBadge } from "../../components/Chat/EscalationInsightPanel";

const t = (_key, fallback) => fallback;

const URGENCY_RANK = { High: 3, Medium: 2, Low: 1 };

// Admin and staff both answer citizens in the live chat.
const isAgent = (role) => role === "admin" || role === "staff";

/**
 * Admin Live Agent inbox — real-time over WebSocket (Laravel Reverb).
 *  - private channel `admin.chats`        : every new message → live sidebar
 *  - presence channel `conversation.{id}` : messages, typing, online, seen
 */
function AdminRealAgent() {
  const adminId = parseInt(localStorage.getItem("userId"));
  const currentUser = useMemo(() => {
    try {
      return JSON.parse(localStorage.getItem("user")) || { id: adminId, role: "admin" };
    } catch {
      return { id: adminId, role: "admin" };
    }
  }, [adminId]);

  const [conversations, setConversations] = useState([]);
  const [selectedConversation, setSelectedConversation] = useState(null);
  const [messages, setMessages] = useState([]);
  const [inputValue, setInputValue] = useState("");

  // AI Escalation Intelligence
  const [sortMode, setSortMode] = useState("latest"); // "latest" | "urgency"
  const [insightState, setInsightState] = useState({
    insight: null,
    transcript: [],
    loading: false,
    analysing: false,
  });
  const [urgentAlert, setUrgentAlert] = useState(null);
  const [showInsight, setShowInsight] = useState(() => window.innerWidth >= 1280);

  const messagesEndRef = useRef(null);
  const selectedIdRef = useRef(null);
  selectedIdRef.current = selectedConversation?.id ?? null;

  // =========================
  // HELPERS
  // =========================
  const formatMessage = (msg) => ({
    id: msg.id,
    text: msg.message,
    sender: isAgent(msg.sender?.role) ? "agent" : "user",
    roleLabel: msg.sender?.role === "staff" ? "Staff" : "Admin",
    senderName: msg.sender?.name || `User #${msg.sender_id}`,
    timestamp: new Date(msg.created_at),
    isRead: !!msg.is_read,
  });

  // Shape each conversation for the sidebar: name, last message, unread count.
  const summarise = (conv) => {
    const msgs = conv.messages || [];
    const last = msgs[msgs.length - 1];
    return {
      ...conv,
      userName: conv.user?.name || `User #${conv.user_id}`,
      lastMessage: last?.message || "",
      lastAt: last?.created_at || conv.updated_at,
      unread: msgs.filter(
        (m) => !m.is_read && parseInt(m.sender_id) === parseInt(conv.user_id)
      ).length,
      insight: conv.insight || null,
    };
  };

  const sortByLatest = (list) =>
    [...list].sort((a, b) => new Date(b.lastAt) - new Date(a.lastAt));

  // =========================
  // LOAD CONVERSATIONS
  // =========================
  const loadConversations = useCallback(async () => {
    try {
      const res = await adminChatAPI.getConversations();
      const data = (res.data ?? res).map(summarise);

      setConversations(sortByLatest(data));
      setSelectedConversation((current) => current ?? data[0] ?? null);
    } catch (err) {
      console.error("Failed to load conversations", err);
    }
  }, []);

  useEffect(() => {
    loadConversations();
  }, [loadConversations]);

  // =========================
  // LOAD MESSAGES OF SELECTED CHAT
  // =========================
  const loadMessages = useCallback(async () => {
    const convId = selectedIdRef.current;
    if (!convId) return;

    try {
      const res = await adminChatAPI.getMessages(convId);
      const data = res.data ?? res;
      setMessages(data.map(formatMessage));

      adminChatAPI.markAsRead(convId, adminId).catch(() => {});
      setConversations((prev) =>
        prev.map((c) => (c.id === convId ? { ...c, unread: 0 } : c))
      );
    } catch (err) {
      console.error("Failed to load messages", err);
    }
  }, [adminId]);

  useEffect(() => {
    setMessages([]);
    loadMessages();
  }, [selectedConversation?.id, loadMessages]);

  // =========================
  // AI ESCALATION INSIGHT OF SELECTED CHAT
  // =========================
  const analyseNow = useCallback(async (force = false) => {
    const convId = selectedIdRef.current;
    if (!convId) return;

    setInsightState((s) => ({ ...s, analysing: true }));
    try {
      const data = await escalationAPI.analyseNow(convId, force);
      if (selectedIdRef.current !== convId) return;
      setInsightState((s) => ({
        ...s,
        insight: data.insight,
        transcript: data.transcript || [],
        analysing: false,
      }));
    } catch (err) {
      console.error("AI analysis failed", err);
      setInsightState((s) => ({ ...s, analysing: false }));
    }
  }, []);

  useEffect(() => {
    const convId = selectedConversation?.id;
    if (!convId) return;

    let cancelled = false;
    setInsightState({ insight: null, transcript: [], loading: true, analysing: false });

    escalationAPI
      .getInsights(convId)
      .then((data) => {
        if (cancelled) return;
        setInsightState({
          insight: data.insight,
          transcript: data.transcript || [],
          loading: false,
          analysing: false,
        });
        // No analysis yet, or new messages since → analyse now. This also
        // covers the case where the queue worker is not running.
        if (!data.insight || data.is_stale) analyseNow(false);
      })
      .catch((err) => {
        console.error("Failed to load AI insight", err);
        if (!cancelled) setInsightState((s) => ({ ...s, loading: false }));
      });

    return () => {
      cancelled = true;
    };
  }, [selectedConversation?.id, analyseNow]);

  // =========================
  // REAL-TIME: ADMIN INBOX (all conversations)
  // =========================
  useEffect(() => {
    if (!localStorage.getItem("authToken")) return;

    const echo = getEcho();

    echo
      .private("admin.chats")
      .listen(".message.sent", (msg) => {
        setConversations((prev) => {
          const exists = prev.some((c) => c.id === msg.conversation_id);
          if (!exists) {
            // Brand-new conversation → fetch the list again.
            loadConversations();
            return prev;
          }

          const isOpen = msg.conversation_id === selectedIdRef.current;
          const fromUser = !isAgent(msg.sender?.role);

          return sortByLatest(
            prev.map((c) =>
              c.id === msg.conversation_id
                ? {
                    ...c,
                    lastMessage: msg.message,
                    lastAt: msg.created_at,
                    unread: !isOpen && fromUser ? c.unread + 1 : c.unread,
                  }
                : c
            )
          );
        });
      })
      // AI finished (re)analysing a conversation → update badge / panel live.
      .listen(".escalation.updated", ({ conversation_id, insight }) => {
        setConversations((prev) => {
          const before = prev.find((c) => c.id === conversation_id);
          if (
            insight?.urgency === "High" &&
            before?.insight?.urgency !== "High"
          ) {
            setUrgentAlert({
              conversationId: conversation_id,
              userName: before?.userName || `User #${conversation_id}`,
              summary: insight.summary,
            });
          }
          return prev.map((c) => (c.id === conversation_id ? { ...c, insight } : c));
        });

        if (conversation_id === selectedIdRef.current) {
          setInsightState((s) => ({ ...s, insight, analysing: false }));
          escalationAPI
            .getInsights(conversation_id)
            .then((data) => {
              if (selectedIdRef.current === conversation_id) {
                setInsightState((s) => ({ ...s, transcript: data.transcript || [] }));
              }
            })
            .catch(() => {});
        }
      })
      .error((err) => console.error("admin.chats channel error:", err));

    return () => echo.leave("admin.chats");
  }, [loadConversations]);

  // =========================
  // REAL-TIME: SELECTED CONVERSATION
  // =========================
  const { connectionState, others, typingUser, notifyTyping } = useRealtimeChat(
    selectedConversation?.id,
    currentUser,
    {
      onMessage: (msg) => {
        setMessages((prev) =>
          prev.some((m) => m.id === msg.id) ? prev : [...prev, formatMessage(msg)]
        );
        if (!isAgent(msg.sender?.role)) {
          adminChatAPI.markAsRead(msg.conversation_id, adminId).catch(() => {});
        }
      },
      onRead: (e) => {
        // Only the citizen reading counts as "Seen", not another agent.
        if (parseInt(e.reader_id) !== parseInt(selectedConversation?.user_id)) return;
        setMessages((prev) =>
          prev.map((m) => (m.sender === "agent" ? { ...m, isRead: true } : m))
        );
      },
      onReconnect: () => {
        loadConversations();
        loadMessages();
      },
    }
  );

  const userOnline = others.some((m) => !isAgent(m.role));

  // =========================
  // SCROLL
  // =========================
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, typingUser]);

  // =========================
  // SEND MESSAGE
  // =========================
  const handleSendMessage = async (e) => {
    e.preventDefault();

    if (!inputValue.trim() || !selectedConversation) return;

    const text = inputValue;
    setInputValue("");
    notifyTyping(false);

    try {
      const res = await adminChatAPI.sendMessage(selectedConversation.id, adminId, text);
      if (res?.data?.id) {
        setMessages((prev) =>
          prev.some((m) => m.id === res.data.id) ? prev : [...prev, formatMessage(res.data)]
        );
      }
    } catch (err) {
      console.error("Send message failed", err);
      setInputValue(text);
    }
  };

  const handleInputChange = (e) => {
    setInputValue(e.target.value);
    notifyTyping(e.target.value.length > 0);
  };

  const formatTime = (value) =>
    value
      ? new Date(value).toLocaleTimeString("en-MY", { hour: "2-digit", minute: "2-digit" })
      : "";

  const lastAgentMessageId = [...messages].reverse().find((m) => m.sender === "agent")?.id;
  const selectedSummary = conversations.find((c) => c.id === selectedConversation?.id);

  // Inbox order: latest activity, or most urgent first (then latest).
  const visibleConversations =
    sortMode === "urgency"
      ? [...conversations].sort(
          (a, b) =>
            (URGENCY_RANK[b.insight?.urgency] || 0) - (URGENCY_RANK[a.insight?.urgency] || 0) ||
            new Date(b.lastAt) - new Date(a.lastAt)
        )
      : conversations;

  const openUrgentConversation = () => {
    const conv = conversations.find((c) => c.id === urgentAlert?.conversationId);
    if (conv) setSelectedConversation(conv);
    setUrgentAlert(null);
  };

  return (
    <div className="relative flex h-[calc(100vh-105px)] bg-gray-100">
      {/* URGENT ENQUIRY ALERT (real-time) */}
      {urgentAlert && (
        <div className="absolute top-3 left-1/2 -translate-x-1/2 z-20 w-[28rem] max-w-[90%] bg-white border border-red-200 shadow-lg rounded-xl p-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <UrgencyBadge urgency="High" />
                <span className="font-semibold text-gray-900">
                  Urgent enquiry from {urgentAlert.userName}
                </span>
              </div>
              <p className="text-sm text-gray-600 mt-1 line-clamp-2">{urgentAlert.summary}</p>
            </div>
            <button
              type="button"
              onClick={() => setUrgentAlert(null)}
              className="text-gray-400 hover:text-gray-600 text-lg leading-none"
              aria-label="Dismiss"
            >
              ×
            </button>
          </div>
          <button
            type="button"
            onClick={openUrgentConversation}
            className="mt-3 text-sm font-medium text-white bg-red-600 hover:bg-red-700 px-3 py-1.5 rounded-lg"
          >
            Open chat
          </button>
        </div>
      )}

      {/* SIDEBAR */}
      <div className="w-80 bg-white border-r flex flex-col">
        <div className="p-5 border-b">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h1 className="text-2xl font-bold">Support Chats</h1>
              <p className="text-sm text-gray-500">Admin dashboard</p>
            </div>
            <ConnectionBadge state={connectionState} t={t} />
          </div>

          <div className="mt-3 inline-flex rounded-lg border bg-gray-50 p-0.5 text-xs">
            {[
              ["latest", "Latest"],
              ["urgency", "Most urgent"],
            ].map(([mode, label]) => (
              <button
                key={mode}
                type="button"
                onClick={() => setSortMode(mode)}
                className={`px-3 py-1 rounded-md ${
                  sortMode === mode ? "bg-white shadow-sm font-semibold" : "text-gray-500"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex-1 overflow-y-auto">
          {visibleConversations.map((conv) => (
            <div
              key={conv.id}
              onClick={() => setSelectedConversation(conv)}
              className={`p-4 cursor-pointer border-b hover:bg-gray-50 ${
                selectedConversation?.id === conv.id ? "bg-blue-50" : ""
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="font-semibold truncate">{conv.userName}</div>
                <div className="text-xs text-gray-400 whitespace-nowrap">
                  {formatTime(conv.lastAt)}
                </div>
              </div>

              <div className="flex items-center justify-between gap-2 mt-1">
                <div
                  className={`text-sm truncate ${
                    conv.unread > 0 ? "text-gray-900 font-medium" : "text-gray-500"
                  }`}
                >
                  {conv.lastMessage || conv.status}
                </div>
                {conv.unread > 0 && (
                  <span className="bg-blue-600 text-white text-xs font-semibold rounded-full min-w-[20px] h-5 px-1.5 flex items-center justify-center">
                    {conv.unread}
                  </span>
                )}
              </div>

              {conv.insight?.urgency && (
                <div className="flex items-center gap-1.5 mt-2">
                  <UrgencyBadge urgency={conv.insight.urgency} size="xs" />
                  <span className="text-[11px] text-gray-500 truncate">
                    {conv.insight.enquiry_type} · {conv.insight.category}
                  </span>
                </div>
              )}
            </div>
          ))}
        </div>
      </div>

      {/* CHAT */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* HEADER */}
        <div className="bg-white p-5 border-b">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-xl font-bold flex items-center gap-2 min-w-0">
              <span className="truncate">
                {selectedConversation
                  ? selectedSummary?.userName || `User #${selectedConversation.user_id}`
                  : "Select a chat"}
              </span>
              <UrgencyBadge urgency={insightState.insight?.urgency} />
            </h2>
            {selectedConversation && (
              <button
                type="button"
                onClick={() => setShowInsight((v) => !v)}
                className={`text-xs font-medium px-3 py-1.5 rounded-lg border whitespace-nowrap ${
                  showInsight
                    ? "bg-indigo-600 text-white border-indigo-600"
                    : "bg-white text-indigo-700 border-indigo-200 hover:bg-indigo-50"
                }`}
              >
                <SparklesIcon className="w-4 h-4 inline -mt-0.5 mr-1" />
                AI Insight
              </button>
            )}
          </div>
          {selectedConversation && (
            <p className="text-sm text-gray-500 mt-1 flex items-center gap-2">
              <span
                className={`inline-block w-2 h-2 rounded-full ${
                  userOnline ? "bg-green-500" : "bg-gray-400"
                }`}
              />
              {userOnline ? "User is online in this chat" : "User is not viewing this chat"}
            </p>
          )}
        </div>

        {/* MESSAGES */}
        <div className="flex-1 overflow-y-auto p-6 space-y-4">
          {messages.map((msg) => (
            <div
              key={msg.id}
              className={`flex ${msg.sender === "agent" ? "justify-end" : "justify-start"}`}
            >
              <div className="flex flex-col max-w-xs">
                <div
                  className={`text-xs text-gray-500 mb-1 px-1 ${
                    msg.sender === "agent" ? "text-right" : ""
                  }`}
                >
                  {msg.sender === "agent" ? `${msg.roleLabel} · ${msg.senderName}` : msg.senderName}
                </div>

                <div
                  className={`px-4 py-2 rounded-xl whitespace-pre-wrap break-words ${
                    msg.sender === "agent" ? "bg-blue-600 text-white" : "bg-white border"
                  }`}
                >
                  {msg.text}
                </div>

                <div
                  className={`text-[11px] text-gray-400 mt-1 px-1 ${
                    msg.sender === "agent" ? "text-right" : ""
                  }`}
                >
                  {formatTime(msg.timestamp)}
                  {msg.id === lastAgentMessageId && msg.isRead && " · Seen"}
                </div>
              </div>
            </div>
          ))}

          {typingUser && (
            <div className="flex justify-start">
              <div className="bg-white border px-4 py-2 rounded-xl text-sm text-gray-500 italic">
                {typingUser.name || "User"} is typing…
              </div>
            </div>
          )}

          <div ref={messagesEndRef} />
        </div>

        {/* INPUT */}
        <form onSubmit={handleSendMessage} className="p-4 border-t flex gap-3">
          <input
            className="flex-1 border rounded-xl px-4 py-2"
            value={inputValue}
            onChange={handleInputChange}
            onBlur={() => notifyTyping(false)}
            placeholder="Reply..."
          />

          <button className="bg-blue-600 text-white px-4 rounded-xl">Send</button>
        </form>
      </div>

      {/* AI ESCALATION INTELLIGENCE */}
      {selectedConversation && showInsight && (
        <EscalationInsightPanel
          insight={insightState.insight}
          transcript={insightState.transcript}
          loading={insightState.loading}
          analysing={insightState.analysing}
          onAnalyse={analyseNow}
        />
      )}
    </div>
  );
}

export default AdminRealAgent;
