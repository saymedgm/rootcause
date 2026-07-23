import { useState, useEffect, useRef, useMemo } from "react";
import {
  Terminal,
  Search,
  Heart,
  User,
  Calendar,
  Server,
  AlertTriangle,
  Activity,
  CheckCircle,
  AlertCircle,
  ArrowLeft,
} from "lucide-react";
import ReactQuill from "react-quill-new";
import "react-quill-new/dist/quill.snow.css";
import { isSupabaseConfigured, supabase } from "./supabaseClient";
import withHeader from "./header/withHeader";

const API_BASE =
  import.meta.env.VITE_API_BASE || "http://localhost:8080/api/posts";

const modules = {
  toolbar: {
    container: [
      [{ header: [1, 2, false] }],
      ["bold", "italic", "underline", "strike", "blockquote", "code-block"],
      [{ list: "ordered" }, { list: "bullet" }],
      ["link", "image", "clean"],
    ],
    handlers: {
      image: function () {
        if (!isSupabaseConfigured) {
          alert(
            "Supabase is not configured. Please define VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY in frontend/.env to enable image uploads.",
          );
          return;
        }

        const input = document.createElement("input");
        input.setAttribute("type", "file");
        input.setAttribute("accept", "image/*");
        input.click();

        input.onchange = async () => {
          const file = input.files[0];
          if (!file) return;

          const quill = this.quill;
          const range = quill.getSelection();

          try {
            const fileExt = file.name.split(".").pop();
            const fileName = `${Date.now()}_${Math.random().toString(36).substring(2, 8)}.${fileExt}`;

            // Upload the file to the 'incident-images' bucket
            const { error } = await supabase.storage
              .from("incident-images")
              .upload(fileName, file, {
                cacheControl: "3600",
                upsert: false,
              });

            if (error) throw error;

            // Get Public URL
            const {
              data: { publicUrl },
            } = supabase.storage.from("incident-images").getPublicUrl(fileName);

            // Insert image URL at the cursor position
            quill.insertEmbed(range ? range.index : 0, "image", publicUrl);
          } catch (err) {
            console.error("Error uploading image to Supabase Storage:", err);
            alert(
              'Failed to upload image. Please verify that the "incident-images" bucket exists in your Supabase project and has the appropriate RLS policies.',
            );
          }
        };
      },
    },
  },
};

const formats = [
  "header",
  "bold",
  "italic",
  "underline",
  "strike",
  "blockquote",
  "code-block",
  "list",
  "bullet",
  "link",
  "image",
];

// Loading skeleton grid component for professional loading UX
const SkeletonGrid = () => (
  <div className="skeleton-grid">
    {[1, 2, 3, 4, 5, 6].map((i) => (
      <div key={i} className="skeleton-card">
        <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
          <div className="skeleton-bar skeleton-badge" />
          <div className="skeleton-bar skeleton-service" />
        </div>
        <div>
          <div className="skeleton-bar skeleton-title-1" />
          <div className="skeleton-bar skeleton-title-2" />
        </div>
        <div style={{ marginTop: "auto" }}>
          <div
            className="skeleton-bar skeleton-desc-1"
            style={{ width: "100%" }}
          />
          <div
            className="skeleton-bar skeleton-desc-2"
            style={{ width: "85%", marginTop: "0.5rem" }}
          />
          <div
            className="skeleton-bar skeleton-desc-3"
            style={{ width: "50%", marginTop: "0.5rem" }}
          />
        </div>
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            marginTop: "1.5rem",
            borderTop: "1px solid rgba(255, 255, 255, 0.05)",
            paddingTop: "1rem",
          }}
        >
          <div className="skeleton-bar skeleton-footer-left" />
          <div className="skeleton-bar skeleton-footer-right" />
        </div>
      </div>
    ))}
  </div>
);

function App() {
  const [posts, setPosts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState("");

  // Search & Filter state
  const [searchTerm, setSearchTerm] = useState("");
  const [severityFilter, setSeverityFilter] = useState("all");
  const [serviceFilter, setServiceFilter] = useState("all");

  // Likes tracking state (persisted locally)
  const [likedPosts, setLikedPosts] = useState(() => {
    const saved = localStorage.getItem("postmortem_liked_posts");
    return saved ? new Set(JSON.parse(saved)) : new Set();
  });

  // Form state
  const [formData, setFormData] = useState({
    title: "",
    service: "",
    severity: "Sev-1",
    description: "",
    recoveryAction: "",
    author: "",
  });
  const [formErrors, setFormErrors] = useState({});
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Toasts state
  const [toasts, setToasts] = useState([]);

  // User session state
  const [session, setSession] = useState(null);
  const [authLoading, setAuthLoading] = useState(true);
  const hasShownAuthCallbackError = useRef(false);

  // Custom Hash Router State
  const parseRoute = () => {
    const hash = window.location.hash || "#/";
    if (hash === "#/" || hash === "") {
      return { name: "list" };
    } else if (hash === "#/write") {
      return { name: "write" };
    } else if (hash.startsWith("#/incident/")) {
      const id = hash.replace("#/incident/", "");
      return { name: "detail", id };
    }
    return { name: "list" };
  };

  const [route, setRoute] = useState(parseRoute());

  useEffect(() => {
    const handleHashChange = () => {
      setRoute(parseRoute());
      window.scrollTo(0, 0); // Scroll to top for premium page navigation experience
    };
    window.addEventListener("hashchange", handleHashChange);
    return () => window.removeEventListener("hashchange", handleHashChange);
  }, []);

  // Auto-fill author field on session update
  useEffect(() => {
    if (session?.user?.email) {
      setFormData((prev) => ({ ...prev, author: session.user.email }));
    } else {
      setFormData((prev) => ({ ...prev, author: "" }));
    }
  }, [session]);

  // Fetch posts on load
  useEffect(() => {
    fetchPosts();
  }, []);

  // Save liked posts to localStorage
  useEffect(() => {
    localStorage.setItem(
      "postmortem_liked_posts",
      JSON.stringify(Array.from(likedPosts)),
    );
  }, [likedPosts]);

  const fetchPosts = async () => {
    setLoading(true);
    setErrorMsg("");
    try {
      const response = await fetch(API_BASE);
      if (!response.ok) {
        throw new Error("Failed to retrieve incident logs");
      }
      const data = await response.json();
      setPosts(data);
    } catch (err) {
      console.error(err);
      setErrorMsg(
        "Could not connect to the backend server. Make sure the Spring Boot service is running on port 8080.",
      );
    } finally {
      setLoading(false);
    }
  };

  const addToast = (message, type = "success") => {
    const id = Date.now();
    setToasts((prev) => [...prev, { id, message, type }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4000);
  };

  const handleLike = async (e, id) => {
    e.stopPropagation(); // Prevent navigation triggers

    if (!session) {
      addToast("Please sign in to upvote incident reports!", "error");
      return;
    }

    // Optimistically update or check if already liked
    const isAlreadyLiked = likedPosts.has(id);

    try {
      // Find element and trigger heart bounce animation
      const heartIcon = document.querySelector(`#like-btn-${id} svg`);
      if (heartIcon) {
        heartIcon.classList.add("heart-bounce");
        setTimeout(() => heartIcon.classList.remove("heart-bounce"), 350);
      }

      const response = await fetch(`${API_BASE}/${id}/like`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${session.access_token}`,
        },
      });
      if (!response.ok) throw new Error("Like action failed");

      const updatedPost = await response.json();

      // Update in local posts list
      setPosts((prev) => prev.map((p) => (p.id === id ? updatedPost : p)));

      // Update liked set
      const nextLiked = new Set(likedPosts);
      if (isAlreadyLiked) {
        nextLiked.delete(id);
        addToast("Removed incident upvote", "info");
      } else {
        nextLiked.add(id);
        addToast("Incident upvoted successfully!", "success");
      }
      setLikedPosts(nextLiked);
    } catch (err) {
      console.error(err);
      addToast("Failed to register upvote. Server error.", "error");
    }
  };

  const handleInputChange = (e) => {
    const { name, value } = e.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
    if (formErrors[name]) {
      setFormErrors((prev) => ({ ...prev, [name]: "" }));
    }
  };

  const handleDescriptionChange = (content) => {
    setFormData((prev) => ({ ...prev, description: content }));
    if (formErrors.description) {
      setFormErrors((prev) => ({ ...prev, description: "" }));
    }
  };

  const handleRecoveryChange = (content) => {
    setFormData((prev) => ({ ...prev, recoveryAction: content }));
    if (formErrors.recoveryAction) {
      setFormErrors((prev) => ({ ...prev, recoveryAction: "" }));
    }
  };

  const stripHtml = (html) => {
    if (!html) return "";
    return html
      .replace(/<\/?[^>]+(>|$)/g, " ")
      .replace(/\s+/g, " ")
      .trim();
  };

  const validateForm = () => {
    const errors = {};
    if (!formData.title.trim()) errors.title = "Title is required";
    else if (formData.title.length > 150)
      errors.title = "Title must be 150 characters or less";

    if (!formData.service.trim()) errors.service = "Service name is required";
    if (!formData.severity) errors.severity = "Severity is required";

    const isDescriptionEmpty =
      !formData.description ||
      formData.description.replace(/<[^>]*>/g, "").trim() === "";
    const isRecoveryEmpty =
      !formData.recoveryAction ||
      formData.recoveryAction.replace(/<[^>]*>/g, "").trim() === "";

    if (isDescriptionEmpty)
      errors.description = "Incident description is required";
    if (isRecoveryEmpty)
      errors.recoveryAction = "Recovery action/fix is required";
    if (!formData.author.trim())
      errors.author = "Author name or handle is required";

    setFormErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const handleFormSubmit = async (e) => {
    e.preventDefault();
    if (!validateForm()) return;

    setIsSubmitting(true);
    try {
      const headers = { "Content-Type": "application/json" };
      if (session?.access_token) {
        headers["Authorization"] = `Bearer ${session.access_token}`;
      }

      const response = await fetch(API_BASE, {
        method: "POST",
        headers: headers,
        body: JSON.stringify(formData),
      });

      if (!response.ok) {
        throw new Error("Failed to create incident post");
      }

      const newPost = await response.json();

      // Add new post to top of list
      setPosts((prev) => [newPost, ...prev]);

      // Reset form
      setFormData({
        title: "",
        service: "",
        severity: "Sev-1",
        description: "",
        recoveryAction: "",
        author: session?.user?.email || "",
      });

      // Add Toast & Redirect
      addToast("Production Incident reported successfully!", "success");
      window.location.hash = "#/";
    } catch (err) {
      console.error(err);
      addToast(
        "Failed to submit post-mortem. Please check API connection.",
        "error",
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  // Memoized stats calculation for dashboard
  const stats = useMemo(() => {
    const totalCount = posts.length;
    const sev1Count = posts.filter((p) => p.severity === "Sev-1").length;
    const serviceCount = new Set(posts.map((p) => p.service).filter(Boolean))
      .size;
    const likesCount = posts.reduce((sum, p) => sum + (p.likes || 0), 0);
    return { totalCount, sev1Count, serviceCount, likesCount };
  }, [posts]);

  // Get unique list of services for filters
  const uniqueServices = Array.from(
    new Set(posts.map((p) => p.service)),
  ).filter(Boolean);

  // Filter posts
  const filteredPosts = posts.filter((post) => {
    const matchesSearch =
      post.title.toLowerCase().includes(searchTerm.toLowerCase()) ||
      post.description.toLowerCase().includes(searchTerm.toLowerCase()) ||
      post.author.toLowerCase().includes(searchTerm.toLowerCase()) ||
      post.service.toLowerCase().includes(searchTerm.toLowerCase());

    const matchesSeverity =
      severityFilter === "all" || post.severity === severityFilter;
    const matchesService =
      serviceFilter === "all" || post.service === serviceFilter;

    return matchesSearch && matchesSeverity && matchesService;
  });

  const formatDate = (dateString) => {
    if (!dateString) return "";
    const date = new Date(dateString);
    return date.toLocaleString("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    });
  };

  const formatAuthor = (author) => {
    if (!author) return "";
    if (author.includes("@")) {
      return `@${author.split("@")[0]}`;
    }
    return author;
  };

  // Find post for details view
  const activePost = posts.find((p) => p.id.toString() === route.id);

  return (
    <div>
      {/* Main Container */}
      <main>
        {/* VIEW 1: Dashboard View */}
        {route.name === "list" && (
          <div className="page-view">
            {/* Hero Section */}
            <section className="hero">
              <h1>Production Incidents Directory</h1>
              <p>
                An open database for engineering teams to document critical
                outages, root cause analyses, and the steps taken to bring
                services back online.
              </p>
            </section>

            {/* Statistics Cards */}
            {!loading && !errorMsg && posts.length > 0 && (
              <div className="stats-grid">
                <div className="stat-card">
                  <div className="stat-icon danger">
                    <AlertTriangle size={20} />
                  </div>
                  <div className="stat-info">
                    <span className="stat-value">{stats.sev1Count}</span>
                    <span className="stat-label">Critical Outages</span>
                  </div>
                </div>
                <div className="stat-card">
                  <div className="stat-icon secondary">
                    <Activity size={20} />
                  </div>
                  <div className="stat-info">
                    <span className="stat-value">{stats.totalCount}</span>
                    <span className="stat-label">Total Outages</span>
                  </div>
                </div>
                <div className="stat-card">
                  <div className="stat-icon">
                    <Server size={20} />
                  </div>
                  <div className="stat-info">
                    <span className="stat-value">{stats.serviceCount}</span>
                    <span className="stat-label">Affected Services</span>
                  </div>
                </div>
                <div className="stat-card">
                  <div className="stat-icon warning">
                    <Heart size={20} fill="currentColor" />
                  </div>
                  <div className="stat-info">
                    <span className="stat-value">{stats.likesCount}</span>
                    <span className="stat-label">Total Upvotes</span>
                  </div>
                </div>
              </div>
            )}

            {/* Toolbar */}
            <div className="toolbar">
              <div className="search-container">
                <Search className="search-icon" size={18} />
                <input
                  id="search-box"
                  type="text"
                  className="search-input"
                  placeholder="Search incidents, services, root causes..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                />
              </div>

              <div className="filter-group">
                <select
                  id="filter-severity"
                  className="select-filter"
                  value={severityFilter}
                  onChange={(e) => setSeverityFilter(e.target.value)}
                >
                  <option value="all">All Severities</option>
                  <option value="Sev-1">Sev-1 (Critical)</option>
                  <option value="Sev-2">Sev-2 (Major)</option>
                  <option value="Sev-3">Sev-3 (Minor)</option>
                </select>

                <select
                  id="filter-service"
                  className="select-filter"
                  value={serviceFilter}
                  onChange={(e) => setServiceFilter(e.target.value)}
                >
                  <option value="all">All Services</option>
                  {uniqueServices.map((svc) => (
                    <option key={svc} value={svc}>
                      {svc}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Error Fallback */}
            {errorMsg && (
              <div
                className="empty-state"
                style={{
                  borderColor: "var(--color-sev1-border)",
                  background: "var(--color-sev1-bg)",
                }}
              >
                <AlertCircle
                  size={48}
                  style={{ color: "var(--color-sev1)", marginBottom: "1rem" }}
                />
                <h3
                  style={{ color: "var(--text-main)", marginBottom: "0.5rem" }}
                >
                  Connection Failure
                </h3>
                <p style={{ maxWidth: "600px", margin: "0 auto 1.5rem auto" }}>
                  {errorMsg}
                </p>
                <button className="btn btn-secondary" onClick={fetchPosts}>
                  Retry Connection
                </button>
              </div>
            )}

            {/* Loading Shimmer Skeletons */}
            {loading && !errorMsg && <SkeletonGrid />}

            {/* Incidents List */}
            {!loading && !errorMsg && (
              <div className="incidents-grid">
                {filteredPosts.length === 0 ? (
                  <div className="empty-state">
                    <Terminal
                      size={48}
                      style={{
                        color: "var(--text-dark)",
                        marginBottom: "1rem",
                      }}
                    />
                    <h3>No incidents found</h3>
                    <p>
                      Try clearing filters or search query, or report a new
                      incident.
                    </p>
                  </div>
                ) : (
                  filteredPosts.map((post) => {
                    const isSev1 = post.severity === "Sev-1";
                    const isSev2 = post.severity === "Sev-2";
                    const cardClass = isSev1
                      ? "sev1"
                      : isSev2
                        ? "sev2"
                        : "sev3";
                    const badgeClass = isSev1
                      ? "badge-sev1"
                      : isSev2
                        ? "badge-sev2"
                        : "badge-sev3";
                    const isLiked = likedPosts.has(post.id);

                    return (
                      <div
                        key={post.id}
                        className={`incident-card ${cardClass}`}
                        onClick={() =>
                          (window.location.hash = `#/incident/${post.id}`)
                        }
                        id={`incident-card-${post.id}`}
                      >
                        <div>
                          <div className="card-header">
                            <span className={`badge ${badgeClass}`}>
                              {post.severity}
                            </span>
                            <span className="card-service">{post.service}</span>
                          </div>
                          <h3 className="card-title">{post.title}</h3>
                          <p className="card-description-preview">
                            {stripHtml(post.description)}
                          </p>
                        </div>

                        <div className="card-footer">
                          <div className="card-author">
                            <User size={14} />
                            <span>{formatAuthor(post.author)}</span>
                          </div>

                          <div className="card-actions">
                            <span
                              style={{
                                fontSize: "0.75rem",
                                marginRight: "0.5rem",
                              }}
                            >
                              {formatDate(post.createdAt)}
                            </span>
                            <button
                              className={`like-button ${isLiked ? "liked" : ""}`}
                              onClick={(e) => handleLike(e, post.id)}
                              title="Like this incident log"
                              id={`like-btn-${post.id}`}
                            >
                              <Heart
                                size={14}
                                fill={isLiked ? "currentColor" : "transparent"}
                              />
                              <span>{post.likes}</span>
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            )}
          </div>
        )}

        {/* VIEW 2: Write Incident View */}
        {route.name === "write" && (
          <div className="page-container page-view">
            <div
              className="back-link"
              onClick={() => (window.location.hash = "#/")}
            >
              <ArrowLeft size={16} />
              <span>Back to Dashboard</span>
            </div>

            <div className="glass-card">
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: "0.75rem",
                  marginBottom: "2.5rem",
                  paddingBottom: "1.25rem",
                  borderBottom: "1px solid var(--border-color)",
                }}
              >
                <AlertTriangle
                  size={28}
                  style={{ color: "var(--color-primary-light)" }}
                />
                <div>
                  <h2
                    style={{
                      fontFamily: "var(--font-display)",
                      fontWeight: 800,
                      fontSize: "1.5rem",
                      color: "var(--text-main)",
                      letterSpacing: "-0.5px",
                    }}
                  >
                    REPORT PRODUCTION INCIDENT
                  </h2>
                  <p
                    style={{ color: "var(--text-muted)", fontSize: "0.85rem" }}
                  >
                    Document outage facts, timelines, and resolutions
                  </p>
                </div>
              </div>

              <form onSubmit={handleFormSubmit}>
                <div className="form-group">
                  <label className="form-label">
                    Incident Headline / Title
                  </label>
                  <input
                    id="form-title"
                    type="text"
                    name="title"
                    className="form-input"
                    placeholder="e.g. Memory Leak in UserService causing API timeouts"
                    value={formData.title}
                    onChange={handleInputChange}
                  />
                  {formErrors.title && (
                    <span className="form-error">{formErrors.title}</span>
                  )}
                </div>

                <div className="form-grid">
                  <div className="form-group">
                    <label className="form-label">
                      Affected Service / Module
                    </label>
                    <input
                      id="form-service"
                      type="text"
                      name="service"
                      className="form-input"
                      placeholder="e.g. Auth-Service, DB-Cluster"
                      value={formData.service}
                      onChange={handleInputChange}
                    />
                    {formErrors.service && (
                      <span className="form-error">{formErrors.service}</span>
                    )}
                  </div>

                  <div className="form-group">
                    <label className="form-label">Incident Severity</label>
                    <div className="severity-picker">
                      <div
                        className={`severity-option ${formData.severity === "Sev-1" ? "active sev1" : ""}`}
                        onClick={() =>
                          setFormData((prev) => ({
                            ...prev,
                            severity: "Sev-1",
                          }))
                        }
                      >
                        <span className="severity-option-title">Sev-1</span>
                        <span className="severity-option-subtitle">
                          Critical Outage
                        </span>
                      </div>
                      <div
                        className={`severity-option ${formData.severity === "Sev-2" ? "active sev2" : ""}`}
                        onClick={() =>
                          setFormData((prev) => ({
                            ...prev,
                            severity: "Sev-2",
                          }))
                        }
                      >
                        <span className="severity-option-title">Sev-2</span>
                        <span className="severity-option-subtitle">
                          Degraded State
                        </span>
                      </div>
                      <div
                        className={`severity-option ${formData.severity === "Sev-3" ? "active sev3" : ""}`}
                        onClick={() =>
                          setFormData((prev) => ({
                            ...prev,
                            severity: "Sev-3",
                          }))
                        }
                      >
                        <span className="severity-option-title">Sev-3</span>
                        <span className="severity-option-subtitle">
                          Minor Outage
                        </span>
                      </div>
                    </div>
                    {formErrors.severity && (
                      <span className="form-error">{formErrors.severity}</span>
                    )}
                  </div>
                </div>

                <div className="form-group">
                  <label className="form-label">
                    Reporter Details (Github / Email)
                  </label>
                  <input
                    id="form-author"
                    type="text"
                    name="author"
                    className="form-input"
                    value={session?.user?.email || ""}
                    disabled
                    style={{ opacity: 0.7, cursor: "not-allowed" }}
                  />
                  {formErrors.author && (
                    <span className="form-error">{formErrors.author}</span>
                  )}
                </div>

                <div className="form-group">
                  <label className="form-label">
                    Incident Description & Root Cause
                  </label>
                  <ReactQuill
                    theme="snow"
                    value={formData.description}
                    onChange={handleDescriptionChange}
                    modules={modules}
                    formats={formats}
                    placeholder="What happened? What were the symptoms, telemetry indicators, and what caused the failure?"
                  />
                  {formErrors.description && (
                    <span className="form-error">{formErrors.description}</span>
                  )}
                </div>

                <div className="form-group">
                  <label className="form-label">
                    Recovery Action & Mitigations Taken
                  </label>
                  <ReactQuill
                    theme="snow"
                    value={formData.recoveryAction}
                    onChange={handleRecoveryChange}
                    modules={modules}
                    formats={formats}
                    placeholder="How was it resolved? Mention commands run, configuration fixes, failovers, or hotfixes applied."
                  />
                  {formErrors.recoveryAction && (
                    <span className="form-error">
                      {formErrors.recoveryAction}
                    </span>
                  )}
                </div>

                <div
                  style={{
                    display: "flex",
                    justifyContent: "flex-end",
                    gap: "1rem",
                    marginTop: "2.5rem",
                  }}
                >
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={() => (window.location.hash = "#/")}
                    disabled={isSubmitting}
                  >
                    Cancel
                  </button>
                  <button
                    id="form-submit-btn"
                    type="submit"
                    className="btn btn-primary"
                    disabled={isSubmitting}
                  >
                    {isSubmitting ? "Publishing..." : "Publish Post-Mortem"}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* VIEW 3: Incident Details View */}
        {route.name === "detail" && (
          <div className="page-container page-view">
            <div
              className="back-link"
              onClick={() => (window.location.hash = "#/")}
            >
              <ArrowLeft size={16} />
              <span>Back to Dashboard</span>
            </div>

            {loading ? (
              <div className="glass-card">
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: "0.5rem",
                    marginBottom: "1rem",
                  }}
                >
                  <div className="skeleton-bar skeleton-badge" />
                  <div className="skeleton-bar skeleton-service" />
                </div>
                <div
                  className="skeleton-bar skeleton-title-1"
                  style={{ height: "32px", width: "85%" }}
                />
                <div
                  className="skeleton-bar skeleton-title-2"
                  style={{ height: "32px", width: "50%", marginTop: "0.5rem" }}
                />
                <div
                  className="skeleton-bar skeleton-desc-1"
                  style={{ height: "16px", marginTop: "2rem" }}
                />
                <div
                  className="skeleton-bar skeleton-desc-2"
                  style={{ height: "16px", marginTop: "0.5rem" }}
                />
                <div
                  className="skeleton-bar skeleton-desc-3"
                  style={{ height: "16px", marginTop: "0.5rem" }}
                />
              </div>
            ) : activePost ? (
              <article className="glass-card">
                <header style={{ marginBottom: "2.5rem" }}>
                  <div className="detail-header-meta">
                    <span
                      className={`badge ${
                        activePost.severity === "Sev-1"
                          ? "badge-sev1"
                          : activePost.severity === "Sev-2"
                            ? "badge-sev2"
                            : "badge-sev3"
                      }`}
                    >
                      {activePost.severity}
                    </span>
                    <span
                      className="card-service"
                      style={{ fontSize: "0.9rem" }}
                    >
                      {activePost.service}
                    </span>
                  </div>

                  <h1 className="detail-title">{activePost.title}</h1>

                  <div
                    className="modal-meta-bar"
                    style={{
                      borderBottom: "1px solid var(--border-color)",
                      paddingBottom: "1.25rem",
                    }}
                  >
                    <div className="meta-item">
                      <User size={16} />
                      <span>
                        Reported by{" "}
                        <strong>{formatAuthor(activePost.author)}</strong>
                      </span>
                    </div>
                    <div className="meta-item">
                      <Calendar size={16} />
                      <span>Logged on {formatDate(activePost.createdAt)}</span>
                    </div>
                    <div className="meta-item">
                      <Heart
                        size={16}
                        style={{
                          color: likedPosts.has(activePost.id)
                            ? "#ef4444"
                            : "inherit",
                        }}
                      />
                      <span>{activePost.likes} upvotes</span>
                    </div>
                  </div>
                </header>

                <div className="detail-section">
                  <h3 className="detail-section-title">
                    <AlertTriangle size={18} />
                    Incident & Impact Description
                  </h3>
                  <div
                    className="detail-section-content ql-editor"
                    dangerouslySetInnerHTML={{ __html: activePost.description }}
                  />
                </div>

                <div className="detail-section recovery">
                  <h3 className="detail-section-title">
                    <CheckCircle size={18} />
                    Resolution & Recovery Actions Taken
                  </h3>
                  <div
                    className="detail-section-content ql-editor"
                    dangerouslySetInnerHTML={{
                      __html: activePost.recoveryAction,
                    }}
                  />
                </div>

                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    marginTop: "3.5rem",
                    paddingTop: "1.5rem",
                    borderTop: "1px solid var(--border-color)",
                  }}
                >
                  <button
                    className={`btn ${likedPosts.has(activePost.id) ? "btn-primary" : "btn-secondary"}`}
                    onClick={(e) => handleLike(e, activePost.id)}
                    style={{ gap: "0.5rem" }}
                    id={`like-btn-${activePost.id}`}
                  >
                    <Heart
                      size={16}
                      fill={
                        likedPosts.has(activePost.id)
                          ? "currentColor"
                          : "transparent"
                      }
                    />
                    {likedPosts.has(activePost.id)
                      ? "Upvoted"
                      : "Upvote Post-Mortem"}
                  </button>
                  <button
                    className="btn btn-secondary"
                    onClick={() => (window.location.hash = "#/")}
                  >
                    Return Dashboard
                  </button>
                </div>
              </article>
            ) : (
              <div className="empty-state">
                <AlertCircle
                  size={48}
                  style={{ color: "var(--color-sev1)", marginBottom: "1rem" }}
                />
                <h3>Incident Post-Mortem Not Found</h3>
                <p>
                  The post-mortem report you are looking for might have been
                  deleted, or the identifier is invalid.
                </p>
                <button
                  className="btn btn-primary"
                  style={{ marginTop: "1.5rem" }}
                  onClick={() => (window.location.hash = "#/")}
                >
                  Return Dashboard
                </button>
              </div>
            )}
          </div>
        )}
      </main>

      {/* Footer */}
      <footer className="footer">
        <div className="footer-container">
          <div className="footer-text">
            <span>
              © {new Date().getFullYear()} RootCause. All rights reserved.
            </span>
            <span className="footer-divider">|</span>
            <span>
              Made with ❤️ by <strong>Deepak Mohnani</strong>
            </span>
          </div>
          <div className="footer-links">
            <a
              href="https://www.linkedin.com/in/deepak-mohnani-a8843b191"
              target="_blank"
              rel="noopener noreferrer"
              className="footer-link"
            >
              <svg
                xmlns="http://www.w3.org/2000/svg"
                width="16"
                height="16"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                className="lucide lucide-linkedin"
              >
                <path d="M16 8a6 6 0 0 1 6 6v7h-4v-7a2 2 0 0 0-2-2 2 2 0 0 0-2 2v7h-4v-7a6 6 0 0 1 6-6z" />
                <rect width="4" height="12" x="2" y="9" />
                <circle cx="4" cy="4" r="2" />
              </svg>
              <span>Connect on LinkedIn</span>
            </a>
          </div>
        </div>
      </footer>

      {/* Toast Notifications */}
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
    </div>
  );
}

export default withHeader(App);
