import React, { useState, useEffect, useRef } from 'react';
import { 
  Terminal, 
  Plus, 
  Search, 
  Heart, 
  User, 
  Calendar, 
  Server, 
  AlertTriangle, 
  X, 
  Activity,
  CheckCircle,
  AlertCircle
} from 'lucide-react';
import ReactQuill from 'react-quill-new';
import 'react-quill-new/dist/quill.snow.css';
import { isSupabaseConfigured, supabase } from './supabaseClient';

const API_BASE = import.meta.env.VITE_API_BASE || 'http://localhost:8080/api/posts';

const modules = {
  toolbar: {
    container: [
      [{ 'header': [1, 2, false] }],
      ['bold', 'italic', 'underline', 'strike', 'blockquote', 'code-block'],
      [{'list': 'ordered'}, {'list': 'bullet'}],
      ['link', 'image', 'clean']
    ],
    handlers: {
      image: function() {
        if (!isSupabaseConfigured) {
          alert('Supabase is not configured. Please define VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY in frontend/.env to enable image uploads.');
          return;
        }

        const input = document.createElement('input');
        input.setAttribute('type', 'file');
        input.setAttribute('accept', 'image/*');
        input.click();

        input.onchange = async () => {
          const file = input.files[0];
          if (!file) return;

          const quill = this.quill;
          const range = quill.getSelection();

          // We can insert a temporary text indicator "Uploading image..." that we replace later,
          // or just wait for the upload to complete.
          try {
            const fileExt = file.name.split('.').pop();
            const fileName = `${Date.now()}_${Math.random().toString(36).substring(2, 8)}.${fileExt}`;
            
            // Upload the file to the 'incident-images' bucket
            const { data, error } = await supabase.storage
              .from('incident-images')
              .upload(fileName, file, {
                cacheControl: '3600',
                upsert: false
              });

            if (error) throw error;

            // Get Public URL
            const { data: { publicUrl } } = supabase.storage
              .from('incident-images')
              .getPublicUrl(fileName);

            // Insert image URL at the cursor position
            quill.insertEmbed(range ? range.index : 0, 'image', publicUrl);
          } catch (err) {
            console.error('Error uploading image to Supabase Storage:', err);
            alert('Failed to upload image. Please verify that the "incident-images" bucket exists in your Supabase project and has the appropriate RLS policies.');
          }
        };
      }
    }
  }
};

const formats = [
  'header',
  'bold', 'italic', 'underline', 'strike', 'blockquote', 'code-block',
  'list', 'bullet',
  'link', 'image'
];

function App() {
  const [posts, setPosts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  
  // Search & Filter state
  const [searchTerm, setSearchTerm] = useState('');
  const [severityFilter, setSeverityFilter] = useState('all');
  const [serviceFilter, setServiceFilter] = useState('all');

  // Modal control
  const [selectedPost, setSelectedPost] = useState(null);
  const [showCreateModal, setShowCreateModal] = useState(false);

  // Likes tracking state (persisted locally)
  const [likedPosts, setLikedPosts] = useState(() => {
    const saved = localStorage.getItem('postmortem_liked_posts');
    return saved ? new Set(JSON.parse(saved)) : new Set();
  });

  // Form state
  const [formData, setFormData] = useState({
    title: '',
    service: '',
    severity: 'Sev-1',
    description: '',
    recoveryAction: '',
    author: ''
  });
  const [formErrors, setFormErrors] = useState({});
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Toasts state
  const [toasts, setToasts] = useState([]);

  // User session state
  const [session, setSession] = useState(null);
  const [authLoading, setAuthLoading] = useState(true);
  const hasShownAuthCallbackError = useRef(false);

  // Load session and listen for auth state changes on mount
  useEffect(() => {
    if (!isSupabaseConfigured) {
      setAuthLoading(false);
      return;
    }

    const callbackParams = new URLSearchParams(window.location.search);
    const callbackHashParams = new URLSearchParams(window.location.hash.replace(/^#/, ''));
    const authError =
      callbackParams.get('error_description') ||
      callbackParams.get('error') ||
      callbackHashParams.get('error_description') ||
      callbackHashParams.get('error');

    if (authError && !hasShownAuthCallbackError.current) {
      hasShownAuthCallbackError.current = true;
      addToast(`Google Sign-In failed: ${authError}`, 'error');
    }

    supabase.auth
      .getSession()
      .then(({ data: { session } }) => {
        setSession(session);
      })
      .catch((err) => {
        console.error(err);
        addToast('Unable to read the current sign-in session.', 'error');
      })
      .finally(() => {
        setAuthLoading(false);
      });

    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      setSession(session);
      setAuthLoading(false);
    });

    return () => subscription.unsubscribe();
  }, []);

  // Auto-fill author field on session update
  useEffect(() => {
    if (session?.user?.email) {
      setFormData(prev => ({ ...prev, author: session.user.email }));
    } else {
      setFormData(prev => ({ ...prev, author: '' }));
    }
  }, [session]);

  // Google OAuth Sign In handler
  const handleGoogleSignIn = async () => {
    if (!isSupabaseConfigured) {
      addToast('Supabase is not configured. Add VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY to frontend/.env.', 'error');
      return;
    }

    try {
      const { error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo: window.location.origin
        }
      });
      if (error) throw error;
    } catch (err) {
      console.error(err);
      addToast('Google Sign-In failed: ' + err.message, 'error');
    }
  };

  // Sign Out handler
  const handleSignOut = async () => {
    try {
      const { error } = await supabase.auth.signOut();
      if (error) throw error;
      addToast('Signed out successfully!', 'success');
    } catch (err) {
      console.error(err);
      addToast('Sign-out failed: ' + err.message, 'error');
    }
  };

  // Fetch posts on load
  useEffect(() => {
    fetchPosts();
  }, []);

  // Save liked posts to localStorage
  useEffect(() => {
    localStorage.setItem('postmortem_liked_posts', JSON.stringify(Array.from(likedPosts)));
  }, [likedPosts]);

  const fetchPosts = async () => {
    setLoading(true);
    setErrorMsg('');
    try {
      const response = await fetch(API_BASE);
      if (!response.ok) {
        throw new Error('Failed to retrieve incident logs');
      }
      const data = await response.json();
      setPosts(data);
    } catch (err) {
      console.error(err);
      setErrorMsg('Could not connect to the backend server. Make sure the Spring Boot service is running on port 8080.');
    } finally {
      setLoading(false);
    }
  };

  const addToast = (message, type = 'success') => {
    const id = Date.now();
    setToasts(prev => [...prev, { id, message, type }]);
    setTimeout(() => {
      setToasts(prev => prev.filter(t => t.id !== id));
    }, 4000);
  };

  const handleLike = async (e, id) => {
    e.stopPropagation(); // Prevent opening the detail modal
    
    if (!session) {
      addToast('Please sign in to upvote incident reports!', 'error');
      return;
    }

    // Optimistically update or check if already liked
    const isAlreadyLiked = likedPosts.has(id);
    
    try {
      const response = await fetch(`${API_BASE}/${id}/like`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${session.access_token}`
        }
      });
      if (!response.ok) throw new Error('Like action failed');
      
      const updatedPost = await response.json();
      
      // Update in local posts list
      setPosts(prev => prev.map(p => p.id === id ? updatedPost : p));
      
      // Update selected post details if modal is open
      if (selectedPost && selectedPost.id === id) {
        setSelectedPost(updatedPost);
      }

      // Update liked set
      const nextLiked = new Set(likedPosts);
      if (isAlreadyLiked) {
        nextLiked.delete(id);
        addToast('Removed incident like', 'info');
      } else {
        nextLiked.add(id);
        addToast('Incident liked successfully!', 'success');
      }
      setLikedPosts(nextLiked);

    } catch (err) {
      console.error(err);
      addToast('Failed to register like. Server error.', 'error');
    }
  };

  const handleInputChange = (e) => {
    const { name, value } = e.target;
    setFormData(prev => ({ ...prev, [name]: value }));
    if (formErrors[name]) {
      setFormErrors(prev => ({ ...prev, [name]: '' }));
    }
  };

  const handleDescriptionChange = (content) => {
    setFormData(prev => ({ ...prev, description: content }));
    if (formErrors.description) {
      setFormErrors(prev => ({ ...prev, description: '' }));
    }
  };

  const handleRecoveryChange = (content) => {
    setFormData(prev => ({ ...prev, recoveryAction: content }));
    if (formErrors.recoveryAction) {
      setFormErrors(prev => ({ ...prev, recoveryAction: '' }));
    }
  };

  const stripHtml = (html) => {
    if (!html) return '';
    return html.replace(/<\/?[^>]+(>|$)/g, ' ').replace(/\s+/g, ' ').trim();
  };

  const validateForm = () => {
    const errors = {};
    if (!formData.title.trim()) errors.title = 'Title is required';
    else if (formData.title.length > 150) errors.title = 'Title must be 150 characters or less';
    
    if (!formData.service.trim()) errors.service = 'Service name is required';
    if (!formData.severity) errors.severity = 'Severity is required';
    
    const isDescriptionEmpty = !formData.description || formData.description.replace(/<[^>]*>/g, '').trim() === '';
    const isRecoveryEmpty = !formData.recoveryAction || formData.recoveryAction.replace(/<[^>]*>/g, '').trim() === '';

    if (isDescriptionEmpty) errors.description = 'Incident description is required';
    if (isRecoveryEmpty) errors.recoveryAction = 'Recovery action/fix is required';
    if (!formData.author.trim()) errors.author = 'Author name or handle is required';

    setFormErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const handleFormSubmit = async (e) => {
    e.preventDefault();
    if (!validateForm()) return;

    setIsSubmitting(true);
    try {
      const headers = { 'Content-Type': 'application/json' };
      if (session?.access_token) {
        headers['Authorization'] = `Bearer ${session.access_token}`;
      }

      console.log(session.access_token)

      const response = await fetch(API_BASE, {
        method: 'POST',
        headers: headers,
        body: JSON.stringify(formData)
      });

      if (!response.ok) {
        throw new Error('Failed to create incident post');
      }

      const newPost = await response.json();

      console.log("My post : " + newPost);
      
      // Add new post to top of list
      setPosts(prev => [newPost, ...prev]);
      
      // Reset form & close modal
      setFormData({
        title: '',
        service: '',
        severity: 'Sev-1',
        description: '',
        recoveryAction: '',
        author: session?.user?.email || ''
      });
      setShowCreateModal(false);
      addToast('Production Incident reported successfully!', 'success');
    } catch (err) {
      console.error(err);
      addToast('Failed to submit post-mortem. Please check API connection.', 'error');
    } finally {
      setIsSubmitting(false);
    }
  };

  // Get unique list of services for filters
  const uniqueServices = Array.from(new Set(posts.map(p => p.service))).filter(Boolean);

  // Filter posts
  const filteredPosts = posts.filter(post => {
    const matchesSearch = 
      post.title.toLowerCase().includes(searchTerm.toLowerCase()) ||
      post.description.toLowerCase().includes(searchTerm.toLowerCase()) ||
      post.author.toLowerCase().includes(searchTerm.toLowerCase()) ||
      post.service.toLowerCase().includes(searchTerm.toLowerCase());

    const matchesSeverity = severityFilter === 'all' || post.severity === severityFilter;
    const matchesService = serviceFilter === 'all' || post.service === serviceFilter;

    return matchesSearch && matchesSeverity && matchesService;
  });

  const formatDate = (dateString) => {
    if (!dateString) return '';
    const date = new Date(dateString);
    return date.toLocaleString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false
    });
  };

  const formatAuthor = (author) => {
    if (!author) return '';
    // If it's an email address, extract the username part and prefix it with @
    if (author.includes('@')) {
      return `@${author.split('@')[0]}`;
    }
    // If it's already a full name or other string, return it as is
    return author;
  };

  return (
    <div>
      {/* Header */}
      <header>
        <div className="header-container">
          <div className="logo" onClick={fetchPosts}>
            <span className="logo-icon">
              <Terminal size={24} />
            </span>
            <span>ROOTCAUSE</span>
          </div>
          
          <div style={{ display: 'flex', alignItems: 'center', gap: '1.25rem' }}>
            {session ? (
              <>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.85rem', color: 'var(--text-muted)' }}>
                  <img 
                    src={session.user.user_metadata?.avatar_url || 'https://www.gravatar.com/avatar?d=mp'} 
                    alt="avatar" 
                    style={{ width: '28px', height: '28px', borderRadius: '50%', border: '1px solid var(--border-color)' }}
                  />
                  <span style={{ fontFamily: 'var(--font-sans)', fontWeight: 500, color: 'var(--text-main)' }}>
                    {session.user.user_metadata?.full_name || session.user.user_metadata?.name || session.user.email}
                  </span>
                </div>
                <button className="btn btn-secondary" onClick={handleSignOut} style={{ padding: '0.5rem 1rem', fontSize: '0.8rem', borderRadius: 'var(--radius-sm)' }}>
                  Sign Out
                </button>
                <button 
                  id="btn-report-incident"
                  className="btn btn-primary"
                  onClick={() => setShowCreateModal(true)}
                >
                  <Plus size={18} />
                  Report Incident
                </button>
              </>
            ) : (
              <button className="btn btn-primary" onClick={handleGoogleSignIn} disabled={authLoading}>
                {authLoading ? 'Checking session...' : 'Sign In with Google'}
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Main Container */}
      <main>
        {/* Hero Section */}
        <section className="hero">
          <h1>Production Incidents Directory</h1>
          <p>
            An open database for engineering teams to document critical outages, root cause analyses, and the steps taken to bring services back online.
          </p>
        </section>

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
              {uniqueServices.map(svc => (
                <option key={svc} value={svc}>{svc}</option>
              ))}
            </select>
          </div>
        </div>

        {/* Error Fallback */}
        {errorMsg && (
          <div className="empty-state" style={{ borderColor: 'var(--color-sev1-border)', background: 'var(--color-sev1-bg)' }}>
            <AlertCircle size={48} style={{ color: 'var(--color-sev1)', marginBottom: '1rem' }} />
            <h3 style={{ color: '#fff', marginBottom: '0.5rem' }}>Connection Failure</h3>
            <p style={{ maxWidth: '600px', margin: '0 auto 1.5rem auto' }}>{errorMsg}</p>
            <button className="btn btn-secondary" onClick={fetchPosts}>Retry Connection</button>
          </div>
        )}

        {/* Loading Spinner */}
        {loading && !errorMsg && (
          <div className="empty-state">
            <Activity className="animate-pulse" size={48} style={{ color: 'var(--color-primary-light)', marginBottom: '1rem' }} />
            <p>Fetching production incident records...</p>
          </div>
        )}

        {/* Incidents List */}
        {!loading && !errorMsg && (
          <div className="incidents-grid">
            {filteredPosts.length === 0 ? (
              <div className="empty-state">
                <Terminal size={48} style={{ color: 'var(--text-dark)', marginBottom: '1rem' }} />
                <h3>No incidents found</h3>
                <p>Try clearing filters or search query, or report a new incident.</p>
              </div>
            ) : (
              filteredPosts.map(post => {
                const isSev1 = post.severity === 'Sev-1';
                const isSev2 = post.severity === 'Sev-2';
                const cardClass = isSev1 ? 'sev1' : isSev2 ? 'sev2' : 'sev3';
                const badgeClass = isSev1 ? 'badge-sev1' : isSev2 ? 'badge-sev2' : 'badge-sev3';
                const isLiked = likedPosts.has(post.id);

                return (
                  <div 
                    key={post.id} 
                    className={`incident-card ${cardClass}`}
                    onClick={() => setSelectedPost(post)}
                    id={`incident-card-${post.id}`}
                  >
                    <div>
                      <div className="card-header">
                        <span className={`badge ${badgeClass}`}>{post.severity}</span>
                        <span className="card-service">{post.service}</span>
                      </div>
                      <h3 className="card-title">{post.title}</h3>
                      <p className="card-description-preview">{stripHtml(post.description)}</p>
                    </div>

                    <div className="card-footer">
                      <div className="card-author">
                        <User size={14} />
                        <span>{formatAuthor(post.author)}</span>
                      </div>
                      
                      <div className="card-actions">
                        <span style={{ fontSize: '0.75rem', marginRight: '0.5rem' }}>
                          {formatDate(post.createdAt)}
                        </span>
                        <button 
                          className={`like-button ${isLiked ? 'liked' : ''}`}
                          onClick={(e) => handleLike(e, post.id)}
                          title="Like this incident log"
                          id={`like-btn-${post.id}`}
                        >
                          <Heart size={14} fill={isLiked ? 'currentColor' : 'transparent'} />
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
      </main>

      {/* Footer */}
      <footer className="footer">
        <div className="footer-container">
          <div className="footer-text">
            <span>© {new Date().getFullYear()} RootCause. All rights reserved.</span>
            <span className="footer-divider">|</span>
            <span>Made with ❤️ by <strong>Deepak Mohnani</strong></span>
          </div>
          <div className="footer-links">
            <a 
              href="https://www.linkedin.com/in/deepak-mohnani-a8843b191" 
              target="_blank" 
              rel="noopener noreferrer"
              className="footer-link"
            >
              <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="lucide lucide-linkedin">
                <path d="M16 8a6 6 0 0 1 6 6v7h-4v-7a2 2 0 0 0-2-2 2 2 0 0 0-2 2v7h-4v-7a6 6 0 0 1 6-6z" />
                <rect width="4" height="12" x="2" y="9" />
                <circle cx="4" cy="4" r="2" />
              </svg>
              <span>Connect on LinkedIn</span>
            </a>
          </div>
        </div>
      </footer>

      {/* Detail Modal */}
      {selectedPost && (
        <div className="modal-overlay" onClick={() => setSelectedPost(null)}>
          <div className="modal-content" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <div className="modal-header-info">
                <span className={`badge ${
                  selectedPost.severity === 'Sev-1' ? 'badge-sev1' : 
                  selectedPost.severity === 'Sev-2' ? 'badge-sev2' : 'badge-sev3'
                }`}>{selectedPost.severity}</span>
                <span className="card-service" style={{ fontSize: '0.9rem' }}>{selectedPost.service}</span>
              </div>
              <button className="modal-close" onClick={() => setSelectedPost(null)}>
                <X size={20} />
              </button>
            </div>

            <div className="modal-body">
              <h2 className="modal-title">{selectedPost.title}</h2>
              
              <div className="modal-meta-bar">
                <div className="meta-item">
                  <User size={16} />
                  <span>Reported by <strong>{formatAuthor(selectedPost.author)}</strong></span>
                </div>
                <div className="meta-item">
                  <Calendar size={16} />
                  <span>Logged on {formatDate(selectedPost.createdAt)}</span>
                </div>
                <div className="meta-item">
                  <Heart size={16} style={{ color: likedPosts.has(selectedPost.id) ? '#ef4444' : 'inherit' }} />
                  <span>{selectedPost.likes} upvotes</span>
                </div>
              </div>

              <div className="detail-section">
                <h3 className="detail-section-title">
                  <AlertTriangle size={18} />
                  Incident & Impact Description
                </h3>
                <div 
                  className="detail-section-content ql-editor"
                  dangerouslySetInnerHTML={{ __html: selectedPost.description }}
                />
              </div>

              <div className="detail-section recovery">
                <h3 className="detail-section-title">
                  <CheckCircle size={18} />
                  Resolution & Recovery Actions Taken
                </h3>
                <div 
                  className="detail-section-content ql-editor"
                  dangerouslySetInnerHTML={{ __html: selectedPost.recoveryAction }}
                />
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '1rem', marginTop: '2.5rem' }}>
                <button 
                  className={`btn ${likedPosts.has(selectedPost.id) ? 'btn-primary' : 'btn-secondary'}`}
                  onClick={(e) => handleLike(e, selectedPost.id)}
                  style={{ gap: '0.5rem' }}
                >
                  <Heart size={16} fill={likedPosts.has(selectedPost.id) ? 'currentColor' : 'transparent'} />
                  {likedPosts.has(selectedPost.id) ? 'Liked' : 'Like Post-Mortem'}
                </button>
                <button className="btn btn-secondary" onClick={() => setSelectedPost(null)}>
                  Dismiss View
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Create Incident Modal */}
      {showCreateModal && (
        <div className="modal-overlay" onClick={() => setShowCreateModal(false)}>
          <div className="modal-content" onClick={(e) => e.stopPropagation()} style={{ maxWidth: '650px' }}>
            <div className="modal-header">
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontWeight: 700, fontFamily: 'var(--font-display)' }}>
                <AlertTriangle size={20} style={{ color: 'var(--color-primary-light)' }} />
                <span>REPORT PRODUCTION INCIDENT</span>
              </div>
              <button className="modal-close" onClick={() => setShowCreateModal(false)}>
                <X size={20} />
              </button>
            </div>

            <form onSubmit={handleFormSubmit}>
              <div className="modal-body" style={{ padding: '1.5rem' }}>
                <div className="form-group">
                  <label className="form-label">Incident Headline / Title</label>
                  <input
                    id="form-title"
                    type="text"
                    name="title"
                    className="form-input"
                    placeholder="e.g. Memory Leak in UserService causing API timeouts"
                    value={formData.title}
                    onChange={handleInputChange}
                  />
                  {formErrors.title && <span className="form-error">{formErrors.title}</span>}
                </div>

                <div className="form-grid">
                  <div className="form-group">
                    <label className="form-label">Affected Service / Module</label>
                    <input
                      id="form-service"
                      type="text"
                      name="service"
                      className="form-input"
                      placeholder="e.g. Auth-Service, DB-Cluster"
                      value={formData.service}
                      onChange={handleInputChange}
                    />
                    {formErrors.service && <span className="form-error">{formErrors.service}</span>}
                  </div>

                  <div className="form-group">
                    <label className="form-label">Incident Severity</label>
                    <select
                      id="form-severity"
                      name="severity"
                      className="form-select"
                      value={formData.severity}
                      onChange={handleInputChange}
                    >
                      <option value="Sev-1">Sev-1 (Critical Outage)</option>
                      <option value="Sev-2">Sev-2 (Degraded State)</option>
                      <option value="Sev-3">Sev-3 (Minor Outage)</option>
                    </select>
                    {formErrors.severity && <span className="form-error">{formErrors.severity}</span>}
                  </div>
                </div>

                <div className="form-group">
                  <label className="form-label">Reporter Name / Github Handle</label>
                  <input
                    id="form-author"
                    type="text"
                    name="author"
                    className="form-input"
                    value={session?.user?.email || ''}
                    disabled
                    style={{ opacity: 0.7, cursor: 'not-allowed' }}
                  />
                  {formErrors.author && <span className="form-error">{formErrors.author}</span>}
                </div>

                <div className="form-group">
                  <label className="form-label">Incident Description & Root Cause</label>
                  <ReactQuill
                    theme="snow"
                    value={formData.description}
                    onChange={handleDescriptionChange}
                    modules={modules}
                    formats={formats}
                    placeholder="What happened? What were the symptoms, telemetry indicators, and what caused the failure?"
                  />
                  {formErrors.description && <span className="form-error">{formErrors.description}</span>}
                </div>

                <div className="form-group">
                  <label className="form-label">Recovery Action & Mitigations Taken</label>
                  <ReactQuill
                    theme="snow"
                    value={formData.recoveryAction}
                    onChange={handleRecoveryChange}
                    modules={modules}
                    formats={formats}
                    placeholder="How was it resolved? Mention commands run, configuration fixes, failovers, or hotfixes applied."
                  />
                  {formErrors.recoveryAction && <span className="form-error">{formErrors.recoveryAction}</span>}
                </div>

                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '1rem', marginTop: '2rem' }}>
                  <button 
                    type="button" 
                    className="btn btn-secondary" 
                    onClick={() => setShowCreateModal(false)}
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
                    {isSubmitting ? 'Publishing...' : 'Publish Post-Mortem'}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Toast Notifications */}
      <div className="toast-container">
        {toasts.map(toast => (
          <div key={toast.id} className={`toast ${toast.type === 'error' ? 'error' : toast.type === 'info' ? '' : 'success'}`}>
            {toast.type === 'error' ? <AlertCircle size={18} /> : <CheckCircle size={18} />}
            <span>{toast.message}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

export default App;
