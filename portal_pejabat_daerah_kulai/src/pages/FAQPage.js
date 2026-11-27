import React, { useState, useEffect, useMemo, useRef } from "react";
import { faqAPI } from "../services/api";
import { useTranslation } from "../lang/i18n";
import {
  MagnifyingGlassIcon,
  ExclamationTriangleIcon,
  QuestionMarkCircleIcon,
  PaperAirplaneIcon,
} from "@heroicons/react/24/solid";

const API_BASE = process.env.REACT_APP_API_URL || "http://127.0.0.1:8000/api";

const CATEGORY_LABELS_MS = {
  All: "Semua",
  General: "Umum",
  Welfare: "Kebajikan",
  Licensing: "Pelesenan",
  Complaints: "Aduan",
  Waste: "Pengurusan Sisa",
  Infrastructure: "Infrastruktur",
  "Business License": "Lesen Perniagaan",
};

const COPY = {
  en: {
    loading: "Loading FAQs...",
    loadError: "Unable to retrieve FAQ list. Please try again later.",
    searchError: "Unable to process search request. Please try again.",
    emptySearchError: "Search field cannot be empty.",
    tryAgain: "Try Again",
    title: "Frequently Asked Questions",
    subtitle: "Find official answers to common Kulai District Office enquiries below",
    searchPlaceholder: "Search questions or keywords...",
    searchBtn: "Search",
    searchingBtn: "Searching...",
    allCategories: "All",
    showingResults: (count, term) =>
      `Showing ${count} result${count !== 1 ? "s" : ""} for "${term}"`,
    noMatchTitle: "No matching FAQ found",
    noMatchSub: "Try searching with different keywords or switch category.",
    showAll: "Show all FAQs",
    noFaqTitle: "No FAQ available",
    validUntil: (date) => `Valid until ${date}`,
    supportTitle: "Didn't find the answer?",
    supportSub: "Contact our support team or chat with our AI assistant for further assistance.",
    supportBtn: "Contact Support",
  },
  ms: {
    loading: "Memuatkan Soalan Lazim...",
    loadError: "Tidak dapat memuatkan senarai Soalan Lazim. Sila cuba lagi sebentar nanti.",
    searchError: "Tidak dapat memproses carian. Sila cuba lagi.",
    emptySearchError: "Ruangan carian tidak boleh kosong.",
    tryAgain: "Cuba Lagi",
    title: "Soalan Lazim (FAQ)",
    subtitle: "Dapatkan jawapan rasmi bagi pertanyaan umum Pejabat Daerah Kulai di bawah",
    searchPlaceholder: "Cari soalan atau kata kunci...",
    searchBtn: "Cari",
    searchingBtn: "Mencari...",
    allCategories: "Semua",
    showingResults: (count, term) => `Memaparkan ${count} keputusan bagi "${term}"`,
    noMatchTitle: "Tiada Soalan Lazim yang sepadan",
    noMatchSub: "Cuba cari menggunakan kata kunci lain atau tukar kategori.",
    showAll: "Papar semua Soalan Lazim",
    noFaqTitle: "Tiada Soalan Lazim tersedia",
    validUntil: (date) => `Sah sehingga ${date}`,
    supportTitle: "Tidak jumpa jawapan yang dicari?",
    supportSub: "Hubungi pasukan sokongan kami atau gunakan pembantu AI untuk bantuan lanjut.",
    supportBtn: "Hubungi Sokongan",
  },
};

function formatValidDate(dateStr, lang) {
  if (!dateStr) return "";
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleDateString(lang === "ms" ? "ms-MY" : "en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

function FAQPage() {
  const { lang } = useTranslation();
  const isMs = lang === "ms";
  const text = isMs ? COPY.ms : COPY.en;

  const [faqs, setFaqs] = useState([]);
  const [searchTerm, setSearchTerm] = useState("");
  const [activeCategory, setActiveCategory] = useState("All");
  const [expandedId, setExpandedId] = useState(null);
  const [loading, setLoading] = useState(true);
  const [searching, setSearching] = useState(false);
  const [error, setError] = useState("");
  const [searchError, setSearchError] = useState("");
  const [noResult, setNoResult] = useState(false);

  // Avoid double-counting views in the same page session
  const viewedIdsRef = useRef(new Set());

  useEffect(() => {
    fetchFAQs();
  }, []);

  const fetchFAQs = async () => {
    try {
      setLoading(true);
      setError("");
      setNoResult(false);
      const response = await faqAPI.getAllFAQs();
      setFaqs(response.data || []);
    } catch (err) {
      console.error("Error fetching FAQs:", err);
      setError("loadError");
    } finally {
      setLoading(false);
    }
  };

  const handleSearchClick = async () => {
    if (!searchTerm.trim()) {
      setSearchError(text.emptySearchError);
      return;
    }

    setSearchError("");
    setNoResult(false);
    setSearching(true);
    setActiveCategory("All");

    try {
      const response = await faqAPI.searchFAQs(searchTerm);
      const results = response.data || [];

      if (results.length === 0) {
        setNoResult(true);
        setFaqs([]);
      } else {
        setFaqs(results);
      }
    } catch (err) {
      console.error("Error searching FAQs:", err);
      setSearchError(text.searchError);
    } finally {
      setSearching(false);
    }
  };

  const handleClear = () => {
    setSearchTerm("");
    setSearchError("");
    setNoResult(false);
    setActiveCategory("All");
    fetchFAQs();
  };

  const handleKeyDown = (e) => {
    if (e.key === "Enter") {
      handleSearchClick();
    }
  };

  const toggleExpand = (id) => {
    const opening = expandedId !== id;
    setExpandedId(opening ? id : null);

    // Record view count via GET /api/faq/{id} once per FAQ per session
    if (opening && !viewedIdsRef.current.has(id)) {
      viewedIdsRef.current.add(id);
      fetch(`${API_BASE}/faq/${id}`).catch(() => {});
    }
  };

  // Distinct categories from loaded FAQs
  const categories = useMemo(() => {
    const set = new Set();
    faqs.forEach((f) => {
      if (f.category) set.add(f.category);
    });
    return ["All", ...Array.from(set).sort()];
  }, [faqs]);

  // Filter by selected category
  const visibleFaqs = useMemo(() => {
    if (activeCategory === "All") return faqs;
    return faqs.filter((f) => (f.category || "General") === activeCategory);
  }, [faqs, activeCategory]);

  const getCategoryLabel = (cat) => {
    if (cat === "All") return text.allCategories;
    if (isMs) return CATEGORY_LABELS_MS[cat] || cat;
    return cat;
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center">
        <div className="flex flex-col items-center text-center">
          <div className="mb-4">
            <MagnifyingGlassIcon className="h-12 w-12 text-gray-400" />
          </div>
          <p className="text-xl text-gray-600">{text.loading}</p>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center">
        <div className="flex flex-col items-center text-center">
          <div className="mb-4">
            <ExclamationTriangleIcon className="h-12 w-12 text-red-600 mx-auto" />
          </div>
          <p className="text-xl text-red-600 mb-4">{text.loadError}</p>
          <button onClick={fetchFAQs} className="btn btn-primary">
            {text.tryAgain}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-50">
      <div className="container-custom py-12">
        {/* Header */}
        <div className="mb-10 text-center">
          <h1 className="text-4xl font-bold text-gray-900 mb-4">{text.title}</h1>
          <p className="text-lg text-gray-600">{text.subtitle}</p>
        </div>

        {/* Search Bar with Button */}
        <div className="mb-4 max-w-2xl mx-auto">
          <div className="flex gap-2">
            <div className="relative flex-1">
              <input
                type="text"
                placeholder={text.searchPlaceholder}
                value={searchTerm}
                onChange={(e) => {
                  setSearchTerm(e.target.value);
                  setSearchError("");
                }}
                onKeyDown={handleKeyDown}
                className="form-input w-full"
                style={{
                  borderColor: searchError ? "#ef4444" : "",
                }}
              />
              {searchTerm && (
                <button
                  type="button"
                  onClick={handleClear}
                  style={{
                    position: "absolute",
                    right: 10,
                    top: "50%",
                    transform: "translateY(-50%)",
                    background: "none",
                    border: "none",
                    cursor: "pointer",
                    color: "#9ca3af",
                    fontSize: 18,
                  }}
                >
                  ×
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={handleSearchClick}
              disabled={searching}
              className="btn btn-primary"
              style={{ whiteSpace: "nowrap", opacity: searching ? 0.7 : 1 }}
            >
              {searching ? text.searchingBtn : text.searchBtn}
            </button>
          </div>

          {searchError && (
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: 6,
                marginTop: 8,
                padding: "8px 12px",
                background: "#fef2f2",
                border: "1px solid #fecaca",
                borderRadius: 8,
                fontSize: 13,
                color: "#dc2626",
              }}
            >
              <ExclamationTriangleIcon className="h-5 w-5 text-red-600" />
              <span>{searchError}</span>
            </div>
          )}

          {searchTerm && !searchError && !noResult && visibleFaqs.length > 0 && (
            <p className="text-sm text-gray-600 mt-2">
              {text.showingResults(visibleFaqs.length, searchTerm)}
            </p>
          )}
        </div>

        {/* Category Filter Pills */}
        {!noResult && categories.length > 1 && (
          <div className="max-w-3xl mx-auto flex flex-wrap justify-center gap-2 mb-6">
            {categories.map((cat) => {
              const isActive = activeCategory === cat;
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setActiveCategory(cat)}
                  style={{
                    padding: "6px 14px",
                    borderRadius: 999,
                    fontSize: 13,
                    fontWeight: isActive ? 600 : 500,
                    border: isActive ? "1px solid #1a4fa0" : "1px solid #e5e7eb",
                    background: isActive ? "#1a4fa0" : "#ffffff",
                    color: isActive ? "#ffffff" : "#4b5563",
                    cursor: "pointer",
                    transition: "all 0.15s",
                  }}
                >
                  {getCategoryLabel(cat)}
                </button>
              );
            })}
          </div>
        )}

        {/* FAQ List */}
        <div className="max-w-3xl mx-auto space-y-3 mt-4">
          {noResult || (faqs.length > 0 && visibleFaqs.length === 0) ? (
            <div className="empty-state py-12 text-center">
              <div className="empty-state-icon">
                <QuestionMarkCircleIcon className="h-12 w-12 text-gray-400 mx-auto" />
              </div>
              <p className="empty-state-text mt-3 font-medium text-gray-700">
                {text.noMatchTitle}
              </p>
              <p className="text-gray-500 text-sm mt-1">{text.noMatchSub}</p>
              <button
                type="button"
                onClick={handleClear}
                className="btn btn-primary mt-4"
                style={{ fontSize: 13 }}
              >
                {text.showAll}
              </button>
            </div>
          ) : visibleFaqs.length === 0 ? (
            <div className="empty-state py-12 text-center">
              <div className="empty-state-icon">
                <PaperAirplaneIcon className="h-12 w-12 text-gray-400 mx-auto" />
              </div>
              <p className="empty-state-text mt-3 text-gray-600">{text.noFaqTitle}</p>
            </div>
          ) : (
            visibleFaqs.map((faq) => {
              const primaryQuestion = isMs
                ? faq.question_malay || faq.question_eng
                : faq.question_eng || faq.question_malay;
              const primaryAnswer = isMs
                ? faq.answer_malay || faq.answer_eng
                : faq.answer_eng || faq.answer_malay;

              return (
                <button
                  key={faq.faq_id}
                  type="button"
                  onClick={() => toggleExpand(faq.faq_id)}
                  className={`card-hover w-full text-left transition-all duration-200 ${
                    expandedId === faq.faq_id
                      ? "ring-2 ring-blue-500 ring-opacity-30"
                      : ""
                  }`}
                >
                  <div className="flex justify-between items-start gap-4">
                    <div className="flex-1">
                      <div className="flex flex-wrap items-center gap-2 mb-2">
                        {faq.category && (
                          <span
                            style={{
                              fontSize: 11,
                              fontWeight: 600,
                              background: "#e8f0fb",
                              color: "#1a4fa0",
                              padding: "2px 9px",
                              borderRadius: 10,
                              display: "inline-block",
                            }}
                          >
                            {getCategoryLabel(faq.category)}
                          </span>
                        )}
                        {faq.expires_at && (
                          <span
                            style={{
                              fontSize: 11,
                              fontWeight: 600,
                              background: "#faeeda",
                              color: "#854f0b",
                              padding: "2px 9px",
                              borderRadius: 10,
                              display: "inline-block",
                            }}
                          >
                            {text.validUntil(formatValidDate(faq.expires_at, lang))}
                          </span>
                        )}
                      </div>

                      <h3 className="text-lg font-semibold text-gray-900 text-left">
                        {primaryQuestion}
                      </h3>
                    </div>

                    <span
                      className={`text-xl text-blue-600 flex-shrink-0 transition-transform duration-300 ${
                        expandedId === faq.faq_id ? "rotate-180" : ""
                      }`}
                    >
                      ▼
                    </span>
                  </div>

                  {expandedId === faq.faq_id && (
                    <div className="mt-4 pt-4 border-t border-gray-200">
                      <p className="text-gray-700 leading-relaxed text-left whitespace-pre-line">
                        {primaryAnswer}
                      </p>
                    </div>
                  )}
                </button>
              );
            })
          )}
        </div>

        {/* Contact Support */}
        {visibleFaqs.length > 0 && !noResult && (
          <div className="max-w-3xl mx-auto mt-12 card bg-blue-50 border border-blue-200 text-center">
            <h3 className="text-lg font-semibold text-gray-900 mb-2">
              {text.supportTitle}
            </h3>
            <p className="text-gray-600 mb-4">{text.supportSub}</p>
            <a
              href="mailto:support@kulai.gov.my"
              className="btn btn-primary inline-block"
            >
              {text.supportBtn}
            </a>
          </div>
        )}
      </div>
    </div>
  );
}

export default FAQPage;
