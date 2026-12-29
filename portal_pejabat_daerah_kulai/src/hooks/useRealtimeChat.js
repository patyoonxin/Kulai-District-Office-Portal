import { useEffect, useRef, useState, useCallback } from "react";
import { getEcho, onConnectionChange } from "../services/echo";

/**
 * Real-time chat hook for one live-agent conversation.
 *
 * Joins the presence channel `conversation.{id}` over WebSocket and exposes:
 *   - connectionState : "connected" | "connecting" | "unavailable" | ...
 *   - members         : people currently viewing this conversation
 *   - typingUser      : { id, name, role } of the other party while typing
 *   - notifyTyping()  : call on input change to send a typing indicator
 *
 * Callbacks:
 *   - onMessage(msg)     : a new message was saved (from anyone)
 *   - onRead(event)      : the other party read the messages
 *   - onReconnect()      : socket reconnected — refetch to catch up
 */
export default function useRealtimeChat(
  conversationId,
  currentUser,
  { onMessage, onRead, onReconnect } = {}
) {
  const [connectionState, setConnectionState] = useState("connecting");
  const [members, setMembers] = useState([]);
  const [typingUser, setTypingUser] = useState(null);

  const channelRef = useRef(null);
  const typingTimeoutRef = useRef(null);
  const lastTypingSentRef = useRef(0);
  const wasConnectedRef = useRef(false);

  // Keep latest callbacks without re-subscribing the channel.
  const callbacksRef = useRef({ onMessage, onRead, onReconnect });
  callbacksRef.current = { onMessage, onRead, onReconnect };

  const myId = currentUser?.id ? parseInt(currentUser.id) : null;

  // ── Connection state (shared socket) ─────────────────────────────
  useEffect(() => {
    if (!localStorage.getItem("authToken")) return;

    return onConnectionChange((state) => {
      setConnectionState(state);

      if (state === "connected") {
        if (wasConnectedRef.current) callbacksRef.current.onReconnect?.();
        wasConnectedRef.current = true;
      }
    });
  }, []);

  // ── Conversation presence channel ────────────────────────────────
  useEffect(() => {
    if (!conversationId || !localStorage.getItem("authToken")) return;

    const echo = getEcho();
    const channelName = `conversation.${conversationId}`;

    const channel = echo
      .join(channelName)
      .here((users) => setMembers(users))
      .joining((user) =>
        setMembers((prev) =>
          prev.some((u) => u.id === user.id) ? prev : [...prev, user]
        )
      )
      .leaving((user) => {
        setMembers((prev) => prev.filter((u) => u.id !== user.id));
        setTypingUser((t) => (t && t.id === user.id ? null : t));
      })
      .listen(".message.sent", (msg) => {
        // A new message from the typer means they stopped typing.
        setTypingUser((t) => (t && t.id === msg.sender_id ? null : t));
        callbacksRef.current.onMessage?.(msg);
      })
      .listen(".messages.read", (e) => callbacksRef.current.onRead?.(e))
      .listenForWhisper("typing", (e) => {
        if (e.id === myId) return;
        clearTimeout(typingTimeoutRef.current);

        if (e.typing) {
          setTypingUser(e);
          typingTimeoutRef.current = setTimeout(() => setTypingUser(null), 3000);
        } else {
          setTypingUser(null);
        }
      })
      .error((err) => console.error("Realtime channel error:", err));

    channelRef.current = channel;

    return () => {
      clearTimeout(typingTimeoutRef.current);
      setMembers([]);
      setTypingUser(null);
      channelRef.current = null;
      echo.leave(channelName);
    };
  }, [conversationId, myId]);

  // ── Send typing indicator (throttled to once per 1.5s) ───────────
  const notifyTyping = useCallback(
    (isTyping = true) => {
      const channel = channelRef.current;
      if (!channel || !currentUser) return;

      const now = Date.now();
      if (isTyping && now - lastTypingSentRef.current < 1500) return;
      lastTypingSentRef.current = isTyping ? now : 0;

      channel.whisper("typing", {
        id: myId,
        name: currentUser.name,
        role: currentUser.role,
        typing: isTyping,
      });
    },
    [currentUser, myId]
  );

  const others = members.filter((m) => m.id !== myId);

  return { connectionState, members, others, typingUser, notifyTyping };
}
