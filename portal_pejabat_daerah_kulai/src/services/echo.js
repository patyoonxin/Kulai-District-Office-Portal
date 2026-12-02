/**
 * Real-time WebSocket client (Laravel Echo + Laravel Reverb).
 *
 * The backend runs a Reverb WebSocket server (`php artisan reverb:start`,
 * port 8080). Private / presence channels are authorised against
 * POST /api/broadcasting/auth using the user's Sanctum token.
 *
 * Optional overrides in portal_pejabat_daerah_kulai/.env:
 *   REACT_APP_REVERB_APP_KEY, REACT_APP_REVERB_HOST,
 *   REACT_APP_REVERB_PORT, REACT_APP_REVERB_SCHEME, REACT_APP_API_URL
 */
import Echo from "laravel-echo";
import Pusher from "pusher-js";

window.Pusher = Pusher;

const API_URL = process.env.REACT_APP_API_URL || "http://127.0.0.1:8000/api";
const SCHEME = process.env.REACT_APP_REVERB_SCHEME || "http";
const PORT = Number(process.env.REACT_APP_REVERB_PORT || 8080);

let echoInstance = null;
let echoToken = null;

/**
 * Returns a shared Echo instance. It is rebuilt when the logged-in
 * user's token changes (e.g. logout then login as someone else).
 */
export function getEcho() {
  const token = localStorage.getItem("authToken");

  if (echoInstance && echoToken === token) return echoInstance;

  if (echoInstance) echoInstance.disconnect();

  echoToken = token;
  echoInstance = new Echo({
    broadcaster: "reverb",
    key: process.env.REACT_APP_REVERB_APP_KEY || "beyondlevel-key",
    wsHost: process.env.REACT_APP_REVERB_HOST || "127.0.0.1",
    wsPort: PORT,
    wssPort: PORT,
    forceTLS: SCHEME === "https",
    enabledTransports: ["ws", "wss"],
    authEndpoint: `${API_URL}/broadcasting/auth`,
    auth: {
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: "application/json",
      },
    },
  });

  return echoInstance;
}

/**
 * Subscribe to WebSocket connection state changes.
 * Calls `callback` with "connected" | "connecting" | "unavailable" | "disconnected" ...
 * Returns an unsubscribe function.
 */
export function onConnectionChange(callback) {
  const connection = getEcho().connector.pusher.connection;
  const handler = ({ current }) => callback(current);

  callback(connection.state);
  connection.bind("state_change", handler);

  return () => connection.unbind("state_change", handler);
}

export function disconnectEcho() {
  if (echoInstance) echoInstance.disconnect();
  echoInstance = null;
  echoToken = null;
}
