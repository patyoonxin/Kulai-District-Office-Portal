/**
 * API Service - JSON Database Version
 * Using temporary JSON database for development
 * Later, replace with real backend API calls
 */

import databaseService from '../data/databaseService';
import axios from "axios";


// ============================================
// AUTH ENDPOINTS (JSON Database)
// ============================================
export const authAPI = {
  login: async (payload) => {
    return axios.post("http://127.0.0.1:8000/api/login", payload);
  },

   register: async (name, phoneNo, email, password, password_confirmation) => {
    const response = await axios.post(
      "http://127.0.0.1:8000/api/register",
      {
        name: name,
        phone_number: phoneNo,
        email: email,
        password: password,
        password_confirmation: password_confirmation
      }
    );

    return response;
  },

  logout: async () => {
    localStorage.removeItem('authToken');
    localStorage.removeItem('userId');
    return { data: { message: 'Logout successful' } };
  },

  getProfile: async () => {
    const userId = localStorage.getItem('userId');
    if (!userId) {
      throw new Error('Not authenticated');
    }
    const user = await databaseService.findUserById(parseInt(userId));
    return { data: user };
  },

  updateProfile: async (userData) => {
    // For JSON DB, just return updated data (not persisted)
    return { data: userData };
  },

  changePassword: async (data) => {
    // For JSON DB, just acknowledge (not persisted)
    return { data: { message: 'Password changed successfully' } };
  },

  sendOtp: async (email) => {
  return axios.post("http://127.0.0.1:8000/api/send-otp", {
    email: email
  });
  },

  resetPassword: async (data) => {
  return axios.post("http://127.0.0.1:8000/api/reset-password", {
    phone_number: data.phone_number,
    otp: data.otp,
    password: data.password
  });
  }
};

// ============================================
// COMPLAINT ENDPOINTS (Laravel Backend API)
// ============================================
// Base URL for the Laravel API server
const API_BASE_URL = 'http://127.0.0.1:8000/api';
const BACKEND_ORIGIN = 'http://127.0.0.1:8000';

/** Turn a relative "/storage/..." path from Laravel into a full URL. */
const toAbsoluteUrl = (url) =>
  !url ? null : (url.startsWith('http') ? url : `${BACKEND_ORIGIN}${url}`);

/**
 * Headers for authenticated requests. The Sanctum token is saved by the
 * existing login flow (localStorage 'authToken').
 */
const authHeaders = (extra = {}) => {
  const token = localStorage.getItem('authToken');
  return {
    Accept: 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...extra,
  };
};

/**
 * Build a readable error from a Laravel JSON error response, preferring the
 * first validation message so the UI can show exactly what went wrong.
 */
const apiError = (data, fallback, status) => {
  const firstFieldError = data?.errors ? Object.values(data.errors).flat()[0] : null;
  const err = new Error(firstFieldError || data?.message || fallback);
  err.status = status;
  return err;
};

/** Parse JSON safely (some error pages are not JSON). */
const readJson = async (res) => {
  try { return await res.json(); } catch { return {}; }
};

/**
 * Normalize a complaint row from the backend into the shape the UI expects.
 * Backend status values are capitalized ('Pending', 'In Progress', 'Resolved',
 * 'Rejected'); the UI uses lowercase keys ('pending', 'in_progress', 'resolved').
 */
const normalizeComplaint = (c) => {
  const statusMap = {
    'Pending': 'pending',
    'In Progress': 'in_progress',
    'Resolved': 'resolved',
    'Rejected': 'rejected',
  };

  // attachments column is JSON array of URLs; expose the first one as `attachment`
  const attachments = Array.isArray(c.attachments) ? c.attachments : [];
  const firstAttachment = attachments[0] || null;
  const attachmentUrl = firstAttachment
    ? (firstAttachment.startsWith('http') ? firstAttachment : `http://127.0.0.1:8000${firstAttachment}`)
    : null;

  // The backend returns `responses` as an array of { id, admin_id, message, created_at, admin: { name, ... } }
  // Pass it through so UI components can render the full thread.
  // ADP2 V2: each response may carry admin resolution photos ({ id, url, original_name })
  const responses = (Array.isArray(c.responses) ? c.responses : []).map((r) => ({
    ...r,
    photos: (Array.isArray(r.photos) ? r.photos : []).map((p) => ({ ...p, url: toAbsoluteUrl(p.url) })),
  }));
  // Build a single concatenated string for the legacy `conclusion` field used by the user modal.
  const latestResponse = responses.length > 0 ? responses[responses.length - 1].message : (c.admin_response || null);

  return {
    ...c,
    status: statusMap[c.status] || c.status,
    attachment: attachmentUrl,
    handler: c.handler || null,
    conclusion: latestResponse,
    responses,
  };
};

export const complaintAPI = {
  /**
   * Submit a new complaint to the Laravel backend.
   * Sends multipart/form-data so the file attachment is uploaded.
   */
  submitComplaint: async (formData) => {
    const userId = localStorage.getItem('userId') || 1;

    // Ensure user_id is appended to the FormData
    const payload = formData instanceof FormData ? formData : new FormData();
    if (!(formData instanceof FormData)) {
      Object.entries(formData || {}).forEach(([k, v]) => {
        if (v !== null && v !== undefined) payload.append(k, v);
      });
    }
    payload.append('user_id', userId);

    const res = await fetch(`${API_BASE_URL}/complaints`, {
      method: 'POST',
      body: payload, // do NOT set Content-Type; browser sets multipart boundary
      headers: { Accept: 'application/json' },
    });

    const data = await res.json();
    if (!res.ok) {
      const msg = data?.message || 'Failed to submit complaint';
      throw new Error(msg);
    }

    return { data: normalizeComplaint(data.complaint || data) };
  },

  /**
   * Request an AI-powered category suggestion from the Gemini backend.
   */
  suggestCategory: async (description, categoryNames = []) => {
    const res = await fetch(`${API_BASE_URL}/complaints/suggest-category`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ description, categories: categoryNames }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data?.message || 'Failed to get suggestion');
    return { data };
  },

  /**
   * Fetch the current user's complaints from the database.
   */
  getMyComplaints: async () => {
    const userId = localStorage.getItem('userId') || 1;
    const res = await fetch(`${API_BASE_URL}/complaints?user_id=${userId}`, {
      headers: { Accept: 'application/json' },
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data?.message || 'Failed to load complaints');
    return { data: (data || []).map(normalizeComplaint) };
  },

  /**
   * Fetch a specific complaint by ID.
   */
  getComplaintStatus: async (complaintId) => {
    const userId = localStorage.getItem('userId') || 1;
    const res = await fetch(`${API_BASE_URL}/complaints/${complaintId}?user_id=${userId}`, {
      headers: { Accept: 'application/json' },
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data?.message || 'Failed to load complaint');
    return { data: normalizeComplaint(data) };
  },

  /**
   * Search the current user's complaints with filters.
   * Accepts an object with { q, status, category }.
   * Status filter uses UI keys ('pending', 'in_progress', etc.) and is
   * automatically mapped to the backend's capitalized enum.
   */
  searchMyComplaints: async (filters = {}) => {
    const userId = localStorage.getItem('userId') || 1;
    const statusMap = {
      pending: 'Pending',
      in_progress: 'In Progress',
      resolved: 'Resolved',
      rejected: 'Rejected',
    };

    const params = new URLSearchParams({ user_id: userId });
    if (filters.q) params.append('q', filters.q);
    if (filters.status) params.append('status', statusMap[filters.status] || filters.status);
    if (filters.category) params.append('category', filters.category);

    const res = await fetch(`${API_BASE_URL}/complaints/search?${params.toString()}`, {
      headers: { Accept: 'application/json' },
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data?.message || 'Search failed');
    return { data: (data || []).map(normalizeComplaint) };
  },

  /**
   * Admin: search across all complaints in the system.
   * Accepts { q, status, category, user_name, page }.
   */
  searchAllComplaints: async (filters = {}) => {
    const statusMap = {
      pending: 'Pending',
      in_progress: 'In Progress',
      resolved: 'Resolved',
      rejected: 'Rejected',
    };

    const params = new URLSearchParams();
    if (filters.q) params.append('q', filters.q);
    if (filters.status) params.append('status', statusMap[filters.status] || filters.status);
    if (filters.category) params.append('category', filters.category);
    if (filters.user_name) params.append('user_name', filters.user_name);
    if (filters.priority) params.append('priority', filters.priority);
    if (filters.sort) params.append('sort', filters.sort);
    params.append('page', filters.page || 1);

    const res = await fetch(`${API_BASE_URL}/admin/complaints/search?${params.toString()}`, {
      headers: { Accept: 'application/json' },
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data?.message || 'Search failed');
    const rows = Array.isArray(data) ? data : (data.data || []);
    return {
      data: rows.map(normalizeComplaint),
      meta: {
        current_page: data.current_page || 1,
        last_page: data.last_page || 1,
        total: data.total || rows.length,
        per_page: data.per_page || 10,
      },
    };
  },

  /**
   * Admin: fetch every complaint in the system.
   * Supports pagination via the page parameter.
   */
  getAllComplaints: async (page = 1, filters = {}) => {
    const params = new URLSearchParams({ page });
    if (filters.startDate) params.append('start_date', filters.startDate);
    if (filters.endDate)   params.append('end_date',   filters.endDate);
    // ADP2 V2: urgency filter (High|Medium|Low) and sort (newest|oldest|urgency)
    if (filters.priority)  params.append('priority',   filters.priority);
    if (filters.sort)      params.append('sort',       filters.sort);
    if (filters.status && filters.status !== 'all') {
      params.append('status', filters.status);
    }
    const res = await fetch(`${API_BASE_URL}/admin/complaints?${params.toString()}`, {
      headers: authHeaders(),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data?.message || 'Failed to load complaints');
    // Backend admin index returns a paginator plus overall status_counts
    const rows = Array.isArray(data) ? data : (data.data || []);
    return {
      data: rows.map(normalizeComplaint),
      meta: {
        current_page: data.current_page || 1,
        last_page: data.last_page || 1,
        total: data.total || rows.length,
        per_page: data.per_page || 10,
        status_counts: data.status_counts || null,
      },
    };
  },

  /**
   * Admin: submit a response to a specific complaint.
   */
  respondToComplaint: async (complaintId, response, photos = []) => {
    /*
     * The backend records the authenticated admin (Sanctum token) as the
     * author. ADP2 V2: optional resolution photos are sent as photos[].
     */
    const payload = new FormData();
    payload.append('admin_response', response);
    photos.forEach((file) => payload.append('photos[]', file));

    const res = await fetch(`${API_BASE_URL}/admin/complaints/${complaintId}/respond`, {
      method: 'POST',
      headers: authHeaders(), // no Content-Type: browser sets the multipart boundary
      body: payload,
    });
    const data = await readJson(res);
    if (!res.ok) throw apiError(data, 'Failed to submit response', res.status);
    return { data: data.complaint ? normalizeComplaint(data.complaint) : data, duplicate: !!data.duplicate };
  },

  /**
   * Fetch a single complaint (admin view) including the full response thread.
   */
  getComplaintByIdAdmin: async (complaintId) => {
    const res = await fetch(`${API_BASE_URL}/admin/complaints/${complaintId}`, {
      headers: authHeaders(),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data?.message || 'Failed to load complaint');
    return { data: normalizeComplaint(data) };
  },

  /**
   * Admin: update the status of a complaint.
   * Accepts UI status keys ('pending', 'in_progress', 'resolved', 'rejected')
   * and maps them to the backend's enum values.
   */
  updateComplaintStatus: async (complaintId, status) => {
    const statusMap = {
      pending: 'Pending',
      in_progress: 'In Progress',
      resolved: 'Resolved',
      rejected: 'Rejected',
    };
    const mapped = statusMap[status] || status;

    const res = await fetch(`${API_BASE_URL}/admin/complaints/${complaintId}/status`, {
      method: 'PATCH',
      headers: authHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ status: mapped }),
    });
    const data = await readJson(res);
    // 422 when marking Resolved without resolution photo evidence
    if (!res.ok) throw apiError(data, 'Failed to update status', res.status);
    return { data: normalizeComplaint(data.complaint || data) };
  },

  /**
   * ADP2 V2 — Admin: manually override the urgency level (High | Medium | Low).
   */
  updateComplaintPriority: async (complaintId, priority) => {
    const res = await fetch(`${API_BASE_URL}/admin/complaints/${complaintId}/priority`, {
      method: 'PATCH',
      headers: authHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ priority }),
    });
    const data = await readJson(res);
    if (!res.ok) throw apiError(data, 'Failed to update urgency level', res.status);
    return { data: normalizeComplaint(data.complaint || data) };
  },

  /**
   * ADP2 V2 — UC035: ask Gemini (via the backend) for a draft reply.
   * Nothing is saved or sent; the admin reviews and submits manually.
   * @param {'en'|'ms'} lang
   */
  suggestReply: async (complaintId, lang = 'en') => {
    const res = await fetch(`${API_BASE_URL}/admin/complaints/${complaintId}/suggest-reply`, {
      method: 'POST',
      headers: authHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ lang }),
    });
    const data = await readJson(res);
    if (!res.ok) throw apiError(data, 'AI draft service unavailable', res.status);
    return { data };
  },
};

// ============================================
// ADP2 V2 — IN-APP NOTIFICATIONS (UC034)
// ============================================
export const notificationAPI = {
  /** Latest notifications + unread counter for the logged-in user. */
  list: async (limit = 20) => {
    const res = await fetch(`${API_BASE_URL}/notifications?limit=${limit}`, {
      headers: authHeaders(),
    });
    const data = await readJson(res);
    if (!res.ok) throw apiError(data, 'Failed to load notifications', res.status);
    return { data };
  },

  markAsRead: async (notificationId) => {
    const res = await fetch(`${API_BASE_URL}/notifications/${notificationId}/read`, {
      method: 'PATCH',
      headers: authHeaders(),
    });
    const data = await readJson(res);
    if (!res.ok) throw apiError(data, 'Failed to update notification', res.status);
    return { data };
  },

  markAllAsRead: async () => {
    const res = await fetch(`${API_BASE_URL}/notifications/read-all`, {
      method: 'PATCH',
      headers: authHeaders(),
    });
    const data = await readJson(res);
    if (!res.ok) throw apiError(data, 'Failed to update notifications', res.status);
    return { data };
  },
};

// ============================================
// CHATBOT ENDPOINTS (JSON Database)
// ============================================
// export const chatbotAPI = {
  // sendMessage: async (message) => {
  //   try {
  //     const response = await databaseService.getChatbotResponse(message);
  //     return {
  //       data: {
  //         reply: response,
  //         timestamp: new Date().toISOString()
  //       }
  //     };
  //   } catch (error) {
  //     throw error;
  //   }
  // },
export const chatbotAPI = {
  // Ask the AI agent. `history` = earlier messages [{ sender, text }].
  // The token tells the backend whose complaints may be read (guests have none).
  sendMessage: async (message, history = []) => {
    const token = localStorage.getItem("authToken");
    const res = await fetch(`${API_BASE_URL}/chat`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({ message, history }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data?.message || "Chatbot request failed");
    return { data };
  },

  getChatHistory: async () => {
    return { data: [] };
  }
};

// ============================================================
// FAQ ENDPOINTS (Laravel Backend)
// ============================================================
export const faqAPI = {
  // UC029: View FAQ List (public)
  getAllFAQs: async () => {
    const response = await fetch(`http://127.0.0.1:8000/api/faq`);
    const data = await response.json();
    return { data: data.data || [] };
  },

  // UC031: Search FAQ
  searchFAQs: async (query) => {
    if (!query.trim()) {
      return {
        data: [],
        has_data: false,
        message: "Search field cannot be empty",
      };
    }
    const response = await fetch(
      `http://127.0.0.1:8000/api/faq/search?q=${encodeURIComponent(query)}`,
    );
    const data = await response.json();
    return {
      data: data.data || [],
      has_data: data.has_data || false,
      message: data.message || "",
    };
  },

  // UC032: Admin - Get ALL FAQs including drafts
  adminGetAllFAQs: async () => {
    const token = localStorage.getItem("authToken");
    const response = await fetch(`http://127.0.0.1:8000/api/admin/faq`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    const data = await response.json();
    return { data: data.data || [] };
  },

  // UC032: Add FAQ
  addFAQ: async (faqData) => {
    const token = localStorage.getItem("authToken");
    const response = await fetch(`http://127.0.0.1:8000/api/admin/faq`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(faqData),
    });
    return response.json();
  },

  // UC032: Update FAQ
  updateFAQ: async (faqId, faqData) => {
    const token = localStorage.getItem("authToken");
    const response = await fetch(
      `http://127.0.0.1:8000/api/admin/faq/${faqId}`,
      {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(faqData),
      },
    );
    return response.json();
  },

  // UC032: Delete FAQ
  deleteFAQ: async (faqId) => {
    const token = localStorage.getItem("authToken");
    const response = await fetch(
      `http://127.0.0.1:8000/api/admin/faq/${faqId}`,
      {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
      },
    );
    return response.json();
  },
};
// ============================================
// COMPLAINT CATEGORY ENDPOINTS (Laravel Backend)
// ============================================
export const categoryAPI = {
  getAllCategories: async () => {
    const res = await fetch(`${API_BASE_URL}/admin/complaint-categories`, {
      headers: { Accept: 'application/json' },
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data?.message || 'Failed to load categories');
    return { data };
  },

  getActiveCategories: async () => {
    const res = await fetch(`${API_BASE_URL}/complaint-categories/active`, {
      headers: { Accept: 'application/json' },
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data?.message || 'Failed to load categories');
    return { data };
  },

  createCategory: async (categoryData) => {
    const res = await fetch(`${API_BASE_URL}/admin/complaint-categories`, {
      method: 'POST',
      headers: authHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify(categoryData),
    });
    const data = await readJson(res);
    if (!res.ok) throw apiError(data, 'Failed to create category', res.status);
    return { data };
  },

  updateCategory: async (id, categoryData) => {
    const res = await fetch(`${API_BASE_URL}/admin/complaint-categories/${id}`, {
      method: 'PUT',
      headers: authHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify(categoryData),
    });
    const data = await readJson(res);
    if (!res.ok) throw apiError(data, 'Failed to update category', res.status);
    return { data };
  },

  deleteCategory: async (id) => {
    const res = await fetch(`${API_BASE_URL}/admin/complaint-categories/${id}`, {
      method: 'DELETE',
      headers: authHeaders(),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data?.message || 'Failed to delete category');
    return { data };
  },
};

export const analyticsAPI = {
  getChatAnalytics: async () => {
    return { data: { message: 'Chat analytics' } };
  },

  getComplaintAnalytics: async () => {
    return { data: { message: 'Complaint analytics' } };
  },

  generateReport: async (filters) => {
    return { data: { message: 'Report generated' } };
  }
};

// ============================================
// REAL AGENT CHAT ENDPOINTS (JSON Database)
// ============================================
export const chatAPI = {
  // create or get conversation
  createConversation: async (userId) => {
    const res = await fetch("http://127.0.0.1:8000/api/conversations", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ user_id: userId }),
    });

    return res.json();
  },

  // send message
  sendMessage: async (conversationId, senderId, message) => {
    const res = await fetch("http://127.0.0.1:8000/api/messages", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        conversation_id: conversationId,
        sender_id: senderId,
        message: message,
      }),
    });

    return res.json();
  },

  // get messages
  getMessages: async (conversationId) => {
    const res = await fetch(
      `http://127.0.0.1:8000/api/messages/${conversationId}`
    );

    return res.json();
  },

  // mark the other party's messages as read (triggers a real-time read receipt)
  markAsRead: async (conversationId, readerId) => {
    const res = await fetch(
      `http://127.0.0.1:8000/api/messages/${conversationId}/read`,
      {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({ reader_id: readerId }),
      }
    );
    return res.json();
  },

  // check if user has sent any messages
  checkUserHasConversation: async (userId) => {
    const res = await fetch(
      // `http://127.0.0.1:8000/api/messages?sender_id=${userId}`
      `http://127.0.0.1:8000/api/conversations/has/${userId}`
    );

    return res.json();
  },
};

// ============================================
// ADMIN REAL AGENT CHAT ENDPOINTS (JSON Database)
// ============================================
export const adminChatAPI = {
  // get all conversations
  getConversations: async () => {
    const res = await fetch(`${API_BASE_URL}/conversations`, { headers: authHeaders() });
    const data = await res.json();
    if (!res.ok) throw new Error(data?.message || "Failed to load conversations");
    return data;
  },

  // get messages
  getMessages: async (conversationId) => {
    const res = await fetch(
      `http://127.0.0.1:8000/api/messages/${conversationId}`
    );
    return res.json();
  },

  // send message
  sendMessage: async (conversationId, senderId, message) => {
    const res = await fetch("http://127.0.0.1:8000/api/messages", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        conversation_id: conversationId,
        sender_id: senderId,
        message,
      }),
    });

    return res.json();
  },

  // mark the user's messages as read (triggers a real-time read receipt)
  markAsRead: (conversationId, readerId) =>
    chatAPI.markAsRead(conversationId, readerId),
};

// ============================================
// AI ESCALATION INTELLIGENCE (Laravel Backend)
// ============================================
const escalationHeaders = () => ({
  "Content-Type": "application/json",
  Accept: "application/json",
  Authorization: `Bearer ${localStorage.getItem("authToken")}`,
});

export const escalationAPI = {
  // Citizen: send the AI chatbot conversation that happened before hand-off
  sendHandoffTranscript: async (conversationId, messages) => {
    const res = await fetch(`${API_BASE_URL}/conversations/${conversationId}/handoff`, {
      method: "POST",
      headers: escalationHeaders(),
      body: JSON.stringify({ messages }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data?.message || "Failed to send hand-off transcript");
    return data;
  },

  // Admin: read the AI analysis + chatbot transcript
  getInsights: async (conversationId) => {
    const res = await fetch(`${API_BASE_URL}/admin/conversations/${conversationId}/insights`, {
      headers: escalationHeaders(),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data?.message || "Failed to load AI insights");
    return data;
  },

  // Admin: run the AI analysis now (force = re-analyse even if unchanged)
  analyseNow: async (conversationId, force = false) => {
    const res = await fetch(`${API_BASE_URL}/admin/conversations/${conversationId}/insights`, {
      method: "POST",
      headers: escalationHeaders(),
      body: JSON.stringify({ force }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data?.message || "AI analysis failed");
    return data;
  },
};