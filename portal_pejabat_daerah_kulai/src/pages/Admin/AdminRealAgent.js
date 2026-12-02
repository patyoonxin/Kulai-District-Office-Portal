import React, { useState, useEffect, useRef, useCallback, useMemo } from "react";
import { adminChatAPI } from "../../services/api";
import { getEcho } from "../../services/echo";
import useRealtimeChat from "../../hooks/useRealtimeChat";
import ConnectionBadge from "../../components/Chat/ConnectionBadge";

const t = (_key, fallback) => fallback;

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

  const messagesEndRef = useRef(null);
  const selectedIdRef = useRef(null);
  selectedIdRef.current = selectedConversation?.id ?? null;

  // =========================
  // HELPERS
  // =========================
  const formatMessage = (msg) => ({
    id: msg.id,
    text: msg.message,
    sender: msg.sender?.role === "admin" ? "admin" : "user",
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
          const fromUser = msg.sender?.role !== "admin";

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
        if (msg.sender?.role !== "admin") {
          adminChatAPI.markAsRead(msg.conversation_id, adminId).catch(() => {});
        }
      },
      onRead: (e) => {
        if (parseInt(e.reader_id) === adminId) return;
        setMessages((prev) =>
          prev.map((m) => (m.sender === "admin" ? { ...m, isRead: true } : m))
        );
      },
      onReconnect: () => {
        loadConversations();
        loadMessages();
      },
    }
  );

  const userOnline = others.some((m) => m.role !== "admin");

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

  const lastAdminMessageId = [...messages].reverse().find((m) => m.sender === "admin")?.id;
  const selectedSummary = conversations.find((c) => c.id === selectedConversation?.id);

  return (
    <div className="flex h-[calc(100vh-105px)] bg-gray-100">
      {/* SIDEBAR */}
      <div className="w-80 bg-white border-r flex flex-col">
        <div className="p-5 border-b flex items-start justify-between gap-2">
          <div>
            <h1 className="text-2xl font-bold">Support Chats</h1>
            <p className="text-sm text-gray-500">Admin dashboard</p>
          </div>
          <ConnectionBadge state={connectionState} t={t} />
        </div>

        <div className="flex-1 overflow-y-auto">
          {conversations.map((conv) => (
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
            </div>
          ))}
        </div>
      </div>

      {/* CHAT */}
      <div className="flex-1 flex flex-col">
        {/* HEADER */}
        <div className="bg-white p-5 border-b">
          <h2 className="text-xl font-bold">
            {selectedConversation
              ? selectedSummary?.userName || `User #${selectedConversation.user_id}`
              : "Select a chat"}
          </h2>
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
              className={`flex ${msg.sender === "admin" ? "justify-end" : "justify-start"}`}
            >
              <div className="flex flex-col max-w-xs">
                <div
                  className={`text-xs text-gray-500 mb-1 px-1 ${
                    msg.sender === "admin" ? "text-right" : ""
                  }`}
                >
                  {msg.sender === "admin" ? `Admin · ${msg.senderName}` : msg.senderName}
                </div>

                <div
                  className={`px-4 py-2 rounded-xl whitespace-pre-wrap break-words ${
                    msg.sender === "admin" ? "bg-blue-600 text-white" : "bg-white border"
                  }`}
                >
                  {msg.text}
                </div>

                <div
                  className={`text-[11px] text-gray-400 mt-1 px-1 ${
                    msg.sender === "admin" ? "text-right" : ""
                  }`}
                >
                  {formatTime(msg.timestamp)}
                  {msg.id === lastAdminMessageId && msg.isRead && " · Seen"}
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
    </div>
  );
}

export default AdminRealAgent;
