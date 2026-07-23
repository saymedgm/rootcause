import { memo, useState, useEffect, useRef } from "react";
import {
  Terminal,
  Plus,
  CheckCircle,
  AlertCircle,
  Sun,
  Eclipse,
} from "lucide-react";
import { isSupabaseConfigured, supabase } from "../supabaseClient";
import { useTheme } from "../hooks/useTheme";

const Header = () => {
  const [session, setSession] = useState();
  const [authLoading, setAuthLoading] = useState(true);
  const [toasts, setToasts] = useState([]);
  const { isDark, toggleTheme } = useTheme();

  const addToast = (message, type = "success") => {
    const id = Date.now();
    setToasts((prev) => [...prev, { id, message, type }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4000);
  };
  const hasShownAuthCallbackError = useRef(false);

  useEffect(() => {
    if (!isSupabaseConfigured) {
      setAuthLoading(false);
      return;
    }

    const callbackParams = new URLSearchParams(window.location.search);
    const callbackHashParams = new URLSearchParams(
      window.location.hash.replace(/^#/, ""),
    );
    const authError =
      callbackParams.get("error_description") ||
      callbackParams.get("error") ||
      callbackHashParams.get("error_description") ||
      callbackHashParams.get("error");

    if (authError && !hasShownAuthCallbackError.current) {
      hasShownAuthCallbackError.current = true;
      addToast(`Google Sign-In failed: ${authError}`, "error");
    }

    supabase.auth
      .getSession()
      .then(({ data: { session } }) => {
        setSession(session);
        sessionStorage.setItem("session", JSON.stringify(session));
      })
      .catch((err) => {
        console.error(err);
        addToast("Unable to read the current sign-in session.", "error");
      })
      .finally(() => {
        setAuthLoading(false);
      });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      setSession(session);
      setAuthLoading(false);
    });

    return () => subscription.unsubscribe();
  }, []);

  const handleGoogleSignIn = async () => {
    if (!isSupabaseConfigured) {
      addToast(
        "Supabase is not configured. Add VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY to frontend/.env.",
        "error",
      );
      return;
    }

    try {
      const { error } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: {
          redirectTo: window.location.origin,
        },
      });
      if (error) throw error;
    } catch (err) {
      console.error(err);
      addToast("Google Sign-In failed: " + err.message, "error");
    }
  };

  const handleSignOut = async () => {
    try {
      const { error } = await supabase.auth.signOut();
      if (error) throw error;
      addToast("Signed out successfully!", "success");
      window.location.hash = "#/"; // Go back to dashboard on sign out
    } catch (err) {
      console.error(err);
      addToast("Sign-out failed: " + err.message, "error");
    }
  };
  return (
    <header>
      <div className="header-container">
        <div className="logo" onClick={() => (window.location.hash = "#/")}>
          <span className="logo-icon">
            <Terminal size={24} />
          </span>
          <span>ROOTCAUSE</span>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: "1.25rem" }}>
          {!session ? (
            <>
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: "0.5rem",
                  fontSize: "0.85rem",
                  color: "var(--text-muted)",
                }}
              >
                <button
                  id="btn-report-incident"
                  className="btn btn-primary"
                  style={{ marginRight: "15px" }}
                  onClick={() => (window.location.hash = "#/write")}
                >
                  <Plus size={18} />
                  <span>Report Outage</span>
                </button>
                {isDark ? (
                  <Sun
                    onClick={toggleTheme}
                    style={{
                      cursor: "pointer",
                      marginRight: "10px",
                    }}
                  />
                ) : (
                  <Eclipse
                    onClick={toggleTheme}
                    style={{
                      cursor: "pointer",
                      marginRight: "10px",
                    }}
                  />
                )}

                <img
                  src={
                    // session.user.user_metadata?.avatar_url ||
                    "https://www.gravatar.com/avatar?d=mp"
                  }
                  alt="avatar"
                  style={{
                    width: "28px",
                    height: "28px",
                    borderRadius: "50%",
                    border: "1px solid var(--border-color)",
                  }}
                />
                <span
                  style={{
                    fontFamily: "var(--font-sans)",
                    fontWeight: 500,
                    color: "#fff",
                  }}
                  className="hide-on-mobile"
                >
                  {/* {session.user.user_metadata?.full_name ||
                    session.user.user_metadata?.name ||
                    session.user.email} */}
                  'test'
                </span>
              </div>
              <button
                className="btn btn-secondary"
                onClick={handleSignOut}
                style={{
                  padding: "0.5rem 1rem",
                  fontSize: "0.85rem",
                  borderRadius: "var(--radius-sm)",
                  color: "#fff",
                }}
              >
                Sign Out
              </button>
            </>
          ) : (
            <button
              className="btn btn-primary"
              onClick={handleGoogleSignIn}
              disabled={authLoading}
            >
              {authLoading ? "Checking session..." : "Sign In with Google"}
            </button>
          )}
        </div>
      </div>
      <div className="toast-container">
        {toasts.map((toast) => (
          <div
            key={toast.id}
            className={`toast ${toast.type === "error" ? "error" : toast.type === "info" ? "" : "success"}`}
          >
            {toast.type === "error" ? (
              <AlertCircle size={18} />
            ) : (
              <CheckCircle size={18} />
            )}
            <span>{toast.message}</span>
          </div>
        ))}
      </div>
    </header>
  );
};

export default memo(Header);
