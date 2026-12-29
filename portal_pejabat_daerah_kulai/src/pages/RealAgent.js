import React, { useState, useEffect, useRef, useCallback, useMemo } from "react";
import { useNavigate } from "react-router-dom";
import { chatAPI, escalationAPI } from "../services/api";
import { useTranslation } from "../lang/i18n";
import useRealtimeChat from "../hooks/useRealtimeChat";
import ConnectionBadge from "../components/Chat/ConnectionBadge";

// ============================================
// HAND-OFF: send the AI chatbot history (kept in localStorage by
// ChatbotPage) so the admin's AI summary covers the whole story.
// ============================================
async function sendChatbotTranscript(userId, convId) {
  try {
    const raw = localStorage.getItem(`chat_cache_${userId}`);
    if (!raw) return;

    const cached = JSON.parse(raw);
    if (!cached?.messages || Date.now() > cached.expiry) return;

    const messages = cached.messages
      .filter((m) => m.text && (m.sender === "user" || m.sender === "bot"))
      .map((m) => ({
        sender: m.sender,
        text: String(m.text),
        timestamp: m.timestamp ? new Date(m.timestamp).toISOString() : null,
      }));

    if (!messages.some((m) => m.sender === "user")) return;

    await escalationAPI.sendHandoffTranscript(convId, messages);
  } catch (err) {
    // Not critical — the live chat still works without it.
    console.warn("Chatbot hand-off transcript not sent:", err);
  }
}

/**
 * Live Agent Support (user side) — real-time over WebSocket (Laravel Reverb).
 * Replaces the previous 10-second polling.
 */
function RealAgent() {
  const navigate = useNavigate();
  const { t } = useTranslation();

  const userId = localStorage.getItem("userId");
  const currentUser = useMemo(() => {
    try {
      return JSON.parse(localStorage.getItem("user")) || { id: userId };
    } catch {
      return { id: userId };
    }
  }, [userId]);

  const [conversationId, setConversationId] = useState(null);
  const [inputValue, setInputValue] = useState("");
  const [messages, setMessages] = useState([]);

  const messagesEndRef = useRef(null);

  const welcomeMessage = {
    id: "welcome",
    text: t("hello-how-support", "Hello! 👋 Welcome to Portal Support."),
    sender: "agent",
    senderName: t("admin-support", "Admin Support"),
    timestamp: new Date(),
  };

  // ============================================
  // FORMAT A MESSAGE FROM API / WEBSOCKET
  // ============================================
  const formatMessage = useCallback(
    (msg) => {
      const mine = parseInt(msg.sender_id) === parseInt(userId);
      return {
        id: msg.id,
        text: msg.message,
        sender: mine ? "user" : "agent",
        senderName: mine ? t("you", "You") : t("admin-support", "Admin Support"),
        timestamp: new Date(msg.created_at),
        isRead: !!msg.is_read,
      };
    },
    [userId, t]
  );

  // Append a message once (the sender gets it from both HTTP and WebSocket).
  const upsertMessage = useCallback((formatted) => {
    setMessages((prev) =>
      prev.some((m) => m.id === formatted.id) ? prev : [...prev, formatted]
    );
  }, []);

  // ============================================
  // REDIRECT IF NOT LOGIN
  // ============================================
  useEffect(() => {
    if (!userId) {
      alert("Please login first.");
      navigate("/login");
    }
  }, [userId, navigate]);

  // ============================================
  // INIT CONVERSATION
  // ============================================
  useEffect(() => {
    if (!userId) return;

    const init = async () => {
      try {
        const res = await chatAPI.createConversation(userId);
        const data = res.data || res;
        setConversationId(data.id);

        // AI Escalation Intelligence: hand the AI chatbot conversation
        // over to the admin side so it is included in the case summary.
        sendChatbotTranscript(userId, data.id);
      } catch (error) {
        console.error("Conversation init failed:", error);
      }
    };

    init();
  }, [userId]);

  // ============================================
  // LOAD HISTORY (once, and again after a reconnect)
  // ============================================
  const loadMessages = useCallback(async () => {
    if (!conversationId) return;
    try {
      const res = await chatAPI.getMessages(conversationId);
      const data = res.data || res;
      setMessages(data.map(formatMessage));
      chatAPI.markAsRead(conversationId, userId).catch(() => {});
    } catch (err) {
      console.error("Load messages failed:", err);
    }
  }, [conversationId, formatMessage, userId]);

  useEffect(() => {
    loadMessages();
  }, [loadMessages]);

  // ============================================
  // REAL-TIME (WebSocket)
  // ============================================
  const { connectionState, others, typingUser, notifyTyping } = useRealtimeChat(
    conversationId,
    currentUser,
    {
      onMessage: (msg) => {
        upsertMessage(formatMessage(msg));
        // Admin replied while the user is looking at the chat → mark as seen.
        if (parseInt(msg.sender_id) !== parseInt(userId)) {
          chatAPI.markAsRead(conversationId, userId).catch(() => {});
        }
      },
      onRead: (e) => {
        if (parseInt(e.reader_id) === parseInt(userId)) return;
        setMessages((prev) =>
          prev.map((m) => (m.sender === "user" ? { ...m, isRead: true } : m))
        );
      },
      onReconnect: loadMessages,
    }
  );

  const agentOnline = others.some((m) => m.role === "admin" || m.role === "staff");

  // ============================================
  // AUTO SCROLL
  // ============================================
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, typingUser]);

  // ============================================
  // SEND MESSAGE
  // ============================================
  const handleSendMessage = async (e) => {
    e.preventDefault();

    if (!inputValue.trim() || !conversationId) return;

    const text = inputValue;
    setInputValue("");
    notifyTyping(false);

    try {
      const res = await chatAPI.sendMessage(conversationId, userId, text);
      if (res?.data?.id) upsertMessage(formatMessage(res.data));
      // Auto-replies and admin replies arrive through the WebSocket.
    } catch (error) {
      console.error("Send failed:", error);
      setInputValue(text);
    }
  };

  const handleInputChange = (e) => {
    setInputValue(e.target.value);
    notifyTyping(e.target.value.length > 0);
  };

  const lastOwnMessageId = [...messages].reverse().find((m) => m.sender === "user")?.id;
  const displayMessages = [welcomeMessage, ...messages];

  return (
    <div className="h-[calc(100vh-76px)] flex flex-col bg-gray-50">

      {/* HEADER */}
      <div className="bg-white border-b border-gray-200 shadow-sm p-5 flex items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">
            {t("live-agent-support", "Live Agent Support")}
          </h1>

          <p className="text-sm text-gray-500 mt-1 flex items-center gap-2">
            <span
              className={`inline-block w-2 h-2 rounded-full ${
                agentOnline ? "bg-green-500" : "bg-gray-400"
              }`}
            />
            {agentOnline
              ? t("agent-online", "An agent is online in this chat")
              : t("connected-with-admin-support", "Connected with admin support")}
          </p>
        </div>

        <ConnectionBadge state={connectionState} t={t} />
      </div>

      {/* CHAT */}
      <div className="flex-1 overflow-y-auto p-6 space-y-4">
        {displayMessages.map((message) => {
          const time = new Date(message.timestamp).toLocaleTimeString("en-MY", {
            hour: "2-digit",
            minute: "2-digit",
          });

          return (
            <div
              key={message.id}
              className={`flex ${
                message.sender === "user" ? "justify-end" : "justify-start"
              }`}
            >
              <div
                className={`max-w-xs md:max-w-md lg:max-w-lg px-4 py-3 rounded-2xl shadow-sm ${
                  message.sender === "user"
                    ? "bg-blue-600 text-white rounded-br-none"
                    : "bg-white text-black border border-gray-200 rounded-bl-none"
                }`}
              >
                <div className="text-xs font-semibold mb-1 opacity-80">
                  {message.senderName}
                </div>

                <div className="text-sm whitespace-pre-wrap break-words">{message.text}</div>

                <span className="text-xs block mt-1 opacity-70">
                  {time}
                  {message.id === lastOwnMessageId && message.isRead && (
                    <> · {t("seen", "Seen")}</>
                  )}
                </span>
              </div>
            </div>
          );
        })}

        {typingUser && (
          <div className="flex justify-start">
            <div className="bg-white border border-gray-200 px-4 py-2 rounded-2xl rounded-bl-none text-sm text-gray-500 italic">
              {t("admin-support", "Admin Support")} {t("is-typing", "is typing…")}
            </div>
          </div>
        )}

        <div ref={messagesEndRef} />
      </div>

      {/* INPUT */}
      <form
        onSubmit={handleSendMessage}
        className="bg-white border-t border-gray-200 p-4 flex gap-3"
      >
        <input
          type="text"
          value={inputValue}
          onChange={handleInputChange}
          onBlur={() => notifyTyping(false)}
          className="flex-1 border border-gray-300 p-3 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500"
          placeholder={t("type-your-message", "Type your message here...")}
        />

        <button
          type="submit"
          className="bg-blue-600 hover:bg-blue-700 text-white px-5 rounded-xl transition"
        >
          {t("send", "Send")}
        </button>
      </form>
    </div>
  );
}

export default RealAgent;
