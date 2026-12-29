import React, { useState, useEffect } from "react";
import { Link, useNavigate } from "react-router-dom";
import logo from "../../image/logo.png";
import { LanguageSwitcher, useTranslation } from "../../lang/i18n";
import { chatAPI } from "../../services/api";
import NotificationBell from "./NotificationBell";

/* Tailwind's md breakpoint — used so only one bell instance is mounted. */
const DESKTOP_QUERY = "(min-width: 768px)";

function Navbar({ user, setUser }) {
  const navigate = useNavigate();
  const { t } = useTranslation();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [hasConversation, setHasConversation] = useState(false);
  const [isDesktop, setIsDesktop] = useState(
    () => window.matchMedia?.(DESKTOP_QUERY)?.matches ?? true,
  );

  useEffect(() => {
    const mql = window.matchMedia?.(DESKTOP_QUERY);
    if (!mql) return undefined;
    const onChange = (e) => setIsDesktop(e.matches);
    mql.addEventListener ? mql.addEventListener("change", onChange) : mql.addListener(onChange);
    return () =>
      mql.removeEventListener ? mql.removeEventListener("change", onChange) : mql.removeListener(onChange);
  }, []);

  // ADP2 V2 — complaint notification bell for logged-in residents (not admins)
  const showBell = !!user && user.role !== "admin";

  // Fetch user messages to check if button should be visible
  useEffect(() => {
    const fetchConversation = async () => {
      try {
        // Only fetch if user is logged in and not admin
        if (user && user.id && !["admin", "staff"].includes(user.role)) {
          const response = await chatAPI.checkUserHasConversation(user.id);
          console.log("Navbar - User Messages Response:", response);

          setHasConversation(response.hasConversation);
        } else {
          setHasConversation(false);
        }
      } catch (error) {
        console.error("Error fetching user messages:", error);
        setHasConversation(false);
      }
    };

    fetchConversation();
  }, [user]);

  const handleLogout = () => {
    localStorage.removeItem("authToken");
    setUser(null);
    navigate("/");
    setMobileMenuOpen(false);
  };

  return (
    <nav className="bg-white border-b border-gray-200 shadow-sm sticky top-0 z-50">
      <div className="container-custom flex justify-between items-center py-4">
        {/* Logo */}
        <Link
          to="/"
          className="flex items-center space-x-2 hover:opacity-80 transition-opacity"
        >
          <img
            src={logo}
            alt="Portal Rasmi Logo"
            style={{ height: 32, width: "auto" }}
          />
          <span className="text-xl font-bold text-gray-900">
            Portal Rasmi Pejabat Daerah Kulai
          </span>
        </Link>

        {/* Desktop Navigation */}
        <div className="hidden md:flex items-center space-x-1">
          {user ? (
            <>
              <Link
                to="/chatbot"
                className="px-3 py-2 text-sm font-medium text-gray-700 hover:text-blue-600 hover:bg-blue-50 rounded-lg transition-all duration-200"
              >
                {t("chatbot", "Chatbot")}
              </Link>
              <Link
                to="/complaints"
                className="px-3 py-2 text-sm font-medium text-gray-700 hover:text-blue-600 hover:bg-blue-50 rounded-lg transition-all duration-200"
              >
                {t("complaints", "Complaints")}
              </Link>
              <Link
                to="/faq"
                className="px-3 py-2 text-sm font-medium text-gray-700 hover:text-blue-600 hover:bg-blue-50 rounded-lg transition-all duration-200"
              >
                {t("faq", "FAQ")}
              </Link>
              {hasConversation && (
                <Link
                  to="/real-agent"
                  className="px-3 py-2 text-sm font-medium text-gray-700 hover:text-blue-600 hover:bg-blue-50 rounded-lg transition-all duration-200"
                >
                  {t("my-requests", "My Requests")}
                </Link>
              )}
              <Link
                to="/profile"
                className="px-3 py-2 text-sm font-medium text-gray-700 hover:text-blue-600 hover:bg-blue-50 rounded-lg transition-all duration-200 flex items-center gap-1"
              >
                {t("profile", "Profile")}
              </Link>

              {showBell && isDesktop && <NotificationBell />}

              <LanguageSwitcher style={{ marginLeft: 8 }} />
              <button
                onClick={handleLogout}
                className="btn btn-danger btn-sm ml-2"
              >
                {t("logout", "Log Out")}
              </button>
            </>
          ) : (
            <>
              <Link
                to="/login"
                className="px-3 py-2 text-sm font-medium text-gray-700 hover:text-blue-600 transition-colors duration-200"
              >
                {t("login", "Log In")}
              </Link>
              <Link to="/register" className="btn btn-primary btn-sm">
                {t("register", "Register")}
              </Link>
              <LanguageSwitcher style={{ marginLeft: 8 }} />
            </>
          )}
        </div>

        {/* Mobile: notification bell + menu button */}
        <div className="md:hidden flex items-center gap-1">
        {showBell && !isDesktop && <NotificationBell />}
        <button
          className="p-2 hover:bg-gray-100 rounded-lg transition-colors"
          onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
        >
          <svg
            className="w-6 h-6"
            fill="none"
            stroke="currentColor"
            viewBox="0 0 24 24"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={2}
              d="M4 6h16M4 12h16M4 18h16"
            />
          </svg>
        </button>
        </div>
      </div>

      {/* Mobile Menu */}
      {mobileMenuOpen && (
        <div className="md:hidden border-t border-gray-200 bg-gray-50">
          <div className="container-custom py-4 flex flex-col space-y-2">
            {user ? (
              <>
                <Link
                  to="/chatbot"
                  className="px-3 py-2 text-sm font-medium text-gray-700 hover:bg-blue-50 rounded-lg transition-colors"
                  onClick={() => setMobileMenuOpen(false)}
                >
                  {t("chatbot", "Chatbot")}
                </Link>
                <Link
                  to="/complaints"
                  className="px-3 py-2 text-sm font-medium text-gray-700 hover:bg-blue-50 rounded-lg transition-colors"
                  onClick={() => setMobileMenuOpen(false)}
                >
                  {t("complaints", "Complaints")}
                </Link>
                <Link
                  to="/faq"
                  className="px-3 py-2 text-sm font-medium text-gray-700 hover:bg-blue-50 rounded-lg transition-colors"
                  onClick={() => setMobileMenuOpen(false)}
                >
                  {t("faq", "FAQ")}
                </Link>
                {hasConversation && (
                  <Link
                    to="/real-agent"
                    className="px-3 py-2 text-sm font-medium text-gray-700 hover:bg-blue-50 rounded-lg transition-colors"
                    onClick={() => setMobileMenuOpen(false)}
                  >
                    {t("my-requests", "My Requests")}
                  </Link>
                )}
                
                <button
                  onClick={handleLogout}
                  className="btn btn-danger btn-sm w-full"
                >
                  {t("logout", "Log Out")}
                </button>
              </>
            ) : (
              <>
                <Link
                  to="/login"
                  className="px-3 py-2 text-sm font-medium text-gray-700 hover:bg-blue-50 rounded-lg transition-colors"
                  onClick={() => setMobileMenuOpen(false)}
                >
                  {t("login", "Log In")}
                </Link>
                <Link
                  to="/register"
                  className="btn btn-primary btn-sm w-full"
                  onClick={() => setMobileMenuOpen(false)}
                >
                  {t("register", "Register")}
                </Link>
              </>
            )}
          </div>
        </div>
      )}
    </nav>
  );
}

export default Navbar;
