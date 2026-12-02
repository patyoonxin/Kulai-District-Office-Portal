import React, { useState, useEffect, useRef } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { Card, Btn, Avatar, UrgencyBadge } from '../../components/Admin/AdminUI';
import { complaintAPI } from '../../services/api';
import { useTranslation } from '../../lang/i18n';

/* Color palette for the inline status select (matches list view) */
const STATUS_COLORS = {
  pending:     { bg: '#faeeda', fg: '#854f0b', border: '#e9d3a8' },
  in_progress: { bg: '#e8f0fb', fg: '#1a4fa0', border: '#c1d4ee' },
  resolved:    { bg: '#eaf3de', fg: '#3b6d11', border: '#c7dfaa' },
  rejected:    { bg: '#fcebeb', fg: '#a32d2d', border: '#eecaca' },
};

/* ADP2 V2 — resolution photo limits (mirrors backend validation) */
const PHOTO_TYPES  = ['image/jpeg', 'image/png', 'image/webp'];
const MAX_PHOTOS   = 5;
const MAX_PHOTO_MB = 5;

const initialsOf = (name = '') => {
  const parts = name.trim().split(/\s+/);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
};

/* Stack the two columns on narrow (mobile/tablet) screens */
function useIsNarrow(maxWidth = 900) {
  const query = `(max-width: ${maxWidth}px)`;
  const [narrow, setNarrow] = useState(() => window.matchMedia?.(query)?.matches ?? false);
  useEffect(() => {
    const mql = window.matchMedia?.(query);
    if (!mql) return undefined;
    const onChange = (e) => setNarrow(e.matches);
    mql.addEventListener ? mql.addEventListener('change', onChange) : mql.addListener(onChange);
    return () => (mql.removeEventListener ? mql.removeEventListener('change', onChange) : mql.removeListener(onChange));
  }, [query]);
  return narrow;
}

/**
 * Full-page details view for a single complaint, accessible to admins.
 * Shows the full complaint metadata, the chronological response thread,
 * an inline status selector, and a form to append a new response.
 *
 * ADP2 V2: urgency level (view/override), resolution photos on responses,
 * "Resolved" requires photo evidence, and AI "Suggest Reply" drafts.
 */
function AdminComplaintDetails() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { t } = useTranslation();
  const isNarrow = useIsNarrow();

  const [complaint, setComplaint] = useState(null);
  const [loading, setLoading]     = useState(true);
  const [error, setError]         = useState('');

  const [newResponse, setNewResponse]   = useState('');
  const [responseError, setResponseError] = useState('');
  const [submitting, setSubmitting]       = useState(false);
  const [statusUpdating, setStatusUpdating] = useState(false);
  const [statusError, setStatusError]       = useState('');
  const [flash, setFlash]                   = useState('');

  // ADP2 V2 — resolution photos
  const [photos, setPhotos]         = useState([]); // [{ file, preview }]
  const [photoError, setPhotoError] = useState('');
  const fileInputRef = useRef(null);

  // ADP2 V2 — urgency override
  const [priorityUpdating, setPriorityUpdating] = useState(false);
  const [priorityError, setPriorityError]       = useState('');

  // ADP2 V2 — AI draft (UC035)
  // Drafts default to Bahasa Melayu (the office's official language for replies)
  const [draftLang, setDraftLang]   = useState('ms');
  const [drafting, setDrafting]     = useState(false);
  const [draftError, setDraftError] = useState('');
  const [draftInfo, setDraftInfo]   = useState('');
  const [confirmReplaceOpen, setConfirmReplaceOpen] = useState(false);

  // Close the replace-draft dialog with Escape
  useEffect(() => {
    if (!confirmReplaceOpen) return undefined;
    const onKey = (e) => e.key === 'Escape' && setConfirmReplaceOpen(false);
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [confirmReplaceOpen]);

  const URGENCY_LABELS = {
    High:   t('urgency_high', 'High'),
    Medium: t('urgency_medium', 'Medium'),
    Low:    t('urgency_low', 'Low'),
  };

  /* Pull the complaint (with full response thread) from the backend */
  const load = async ({ silent = false } = {}) => {
    if (!silent) setLoading(true);
    setError('');
    try {
      const res = await complaintAPI.getComplaintByIdAdmin(id);
      setComplaint(res.data);
    } catch (e) {
      setError(e.message || 'Failed to load complaint');
    } finally {
      if (!silent) setLoading(false);
    }
  };

  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { load(); }, [id]);

  /* Free preview object URLs when photos change / page unmounts */
  const photosRef = useRef(photos);
  photosRef.current = photos;
  useEffect(() => () => photosRef.current.forEach((p) => URL.revokeObjectURL(p.preview)), []);

  /* Admin-uploaded resolution evidence (resident attachments never count) */
  const hasResolutionPhoto = !!complaint && (
    complaint.has_resolution_photo
    ?? (complaint.responses || []).some((r) => Array.isArray(r.photos) && r.photos.length > 0)
  );

  const showFlash = (msg) => {
    setFlash(msg);
    setTimeout(() => setFlash(''), 3500);
  };

  /* ── Resolution photos ─────────────────────────────────────────────── */
  const addPhotos = (fileList) => {
    const incoming = Array.from(fileList || []);
    if (!incoming.length) return;
    setPhotoError('');

    if (incoming.some((f) => !PHOTO_TYPES.includes(f.type))) {
      setPhotoError(t('photo_invalid_type', 'Only JPG, PNG or WEBP images are allowed.'));
      return;
    }
    if (incoming.some((f) => f.size > MAX_PHOTO_MB * 1024 * 1024)) {
      setPhotoError(t('photo_too_large', 'Each photo must be 5MB or smaller.'));
      return;
    }
    if (photos.length + incoming.length > MAX_PHOTOS) {
      setPhotoError(t('photo_too_many', 'You can attach up to 5 photos.'));
      return;
    }
    setPhotos((prev) => [...prev, ...incoming.map((file) => ({ file, preview: URL.createObjectURL(file) }))]);
  };

  const removePhoto = (index) => {
    setPhotos((prev) => {
      URL.revokeObjectURL(prev[index].preview);
      return prev.filter((_, i) => i !== index);
    });
    setPhotoError('');
  };

  const clearPhotos = () => {
    photos.forEach((p) => URL.revokeObjectURL(p.preview));
    setPhotos([]);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  /* Append a new admin response (optionally with resolution photos) */
  const submitResponse = async () => {
    const trimmed = newResponse.trim();
    if (!trimmed) {
      setResponseError(t('response_empty', 'Response cannot be empty'));
      return;
    }
    setResponseError('');
    setSubmitting(true);
    try {
      const res = await complaintAPI.respondToComplaint(complaint.id, trimmed, photos.map((p) => p.file));
      setNewResponse('');
      clearPhotos();
      setDraftInfo('');
      setStatusError('');
      showFlash(res.duplicate
        ? t('response_already_sent', 'This response was already sent.')
        : t('response_sent', 'Response sent.'));
      await load({ silent: true });
    } catch (e) {
      // Show validation problems (e.g. invalid photo) as-is; otherwise a generic message.
      setResponseError(e.status === 422 && e.message
        ? e.message
        : t('response_submit_error', 'Failed to send response. Please try again later.'));
    } finally {
      setSubmitting(false);
    }
  };

  /* Inline status update */
  const handleStatusChange = async (newStatus) => {
    if (!complaint || newStatus === complaint.status) return;
    setStatusError('');

    // Frontend guard — the backend enforces the same rule.
    if (newStatus === 'resolved' && !hasResolutionPhoto) {
      setStatusError(t('resolution_photo_required',
        'Please attach at least one resolution photo before marking this complaint as Resolved.'));
      return;
    }

    setStatusUpdating(true);
    try {
      await complaintAPI.updateComplaintStatus(complaint.id, newStatus);
      showFlash(t('status_updated', 'Status updated.'));
      await load({ silent: true });
    } catch (e) {
      setStatusError(e.status === 422 && newStatus === 'resolved'
        ? t('resolution_photo_required', 'Please attach at least one resolution photo before marking this complaint as Resolved.')
        : (e.message || t('status_update_error', 'Failed to update status.')));
    } finally {
      setStatusUpdating(false);
    }
  };

  /* ADP2 V2 — manual urgency override */
  const handlePriorityChange = async (newPriority) => {
    if (!complaint || newPriority === complaint.priority) return;
    setPriorityError('');
    setPriorityUpdating(true);
    try {
      await complaintAPI.updateComplaintPriority(complaint.id, newPriority);
      showFlash(t('urgency_updated', 'Urgency level updated.'));
      await load({ silent: true });
    } catch (e) {
      setPriorityError(t('urgency_update_error', 'Failed to update urgency level.'));
    } finally {
      setPriorityUpdating(false);
    }
  };

  /* ADP2 V2 — UC035: AI draft into the existing response box (never sent automatically).
   * If the admin has already typed something, ask first via an in-app dialog. */
  const handleSuggestReply = () => {
    setDraftError('');
    setDraftInfo('');
    if (newResponse.trim()) {
      setConfirmReplaceOpen(true);
      return;
    }
    generateDraft();
  };

  const generateDraft = async () => {
    setConfirmReplaceOpen(false);
    setDrafting(true);
    try {
      const res = await complaintAPI.suggestReply(complaint.id, draftLang);
      const draft = (res.data?.draft || '').trim();
      if (!draft) throw new Error('empty');
      setNewResponse(draft);
      setResponseError('');
      setDraftInfo(t('ai_draft_inserted', 'AI draft inserted. Review and edit it before sending — it is not sent automatically.'));
    } catch (e) {
      setDraftError(t('ai_draft_error', 'The AI draft service is unavailable right now. You can still type your response manually.'));
    } finally {
      setDrafting(false);
    }
  };

  /* ── Renders ────────────────────────────────────────────────────────── */
  if (loading) {
    return (
      <div style={{ padding: 40, textAlign: 'center', color: '#888780' }}>
        {t('loading', 'Loading...')}
      </div>
    );
  }

  if (error || !complaint) {
    return (
      <div>
        <BackButton onClick={() => navigate('/admin/complaints')} label={t('back_to_complaints', 'Back to Complaints')} />
        <Card>
          <p style={{ color: '#a32d2d' }}>{error || t('complaint_not_found', 'Complaint not found.')}</p>
        </Card>
      </div>
    );
  }

  const palette = STATUS_COLORS[complaint.status] || STATUS_COLORS.pending;
  const submitter = complaint.user || {};
  const responses = Array.isArray(complaint.responses) ? complaint.responses : [];

  const priority = complaint.priority || 'Medium';
  const prioritySourceText = {
    ai:       t('urgency_source_ai', 'Suggested by AI'),
    category: t('urgency_source_category', 'Category default'),
    admin:    t('urgency_source_admin', 'Set by {name}', { name: complaint.priority_updater?.name || 'Admin' }),
  }[complaint.priority_source] || '';

  return (
    <div>
      <BackButton onClick={() => navigate('/admin/complaints')} label={t('back_to_complaints', 'Back to Complaints')} />

      {flash && (
        <div role="status" style={{
          marginBottom: 12, padding: '9px 14px', borderRadius: 8, fontSize: 13,
          background: '#eaf3de', color: '#3b6d11', border: '1px solid #c7dfaa',
        }}>
          {flash}
        </div>
      )}

      {/* ── Header card ─────────────────────────────────────────── */}
      <Card style={{ marginBottom: 16 }}>
        <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 16, flexWrap: 'wrap' }}>
          <div style={{ flex: 1, minWidth: 220 }}>
            <div style={{ fontSize: 11, color: '#aaa89e', marginBottom: 4 }}>
              {t('record_id', 'Record ID')}: {complaint.record_id}
            </div>
            <h1 style={{ fontSize: 22, fontWeight: 600, margin: 0, color: '#1a1a1a', display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
              {complaint.title}
              <UrgencyBadge level={priority} label={URGENCY_LABELS[priority]} />
            </h1>
            <p style={{ fontSize: 12, color: '#888780', marginTop: 6 }}>
              {t('submitted_at', 'Submitted at')}: {new Date(complaint.created_at).toLocaleString()}
            </p>
          </div>

          {/* Inline status dropdown */}
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 6, maxWidth: 320 }}>
            <select
              value={complaint.status}
              disabled={statusUpdating}
              onChange={(e) => handleStatusChange(e.target.value)}
              style={{
                fontSize: 12, fontWeight: 600,
                padding: '6px 28px 6px 12px',
                borderRadius: 12,
                // backgroundColor (not the `background` shorthand): React re-applies
                // only changed keys, and the shorthand would reset backgroundRepeat,
                // tiling the chevron across the badge after a status change.
                backgroundColor: palette.bg, color: palette.fg,
                border: `1px solid ${palette.border}`,
                cursor: statusUpdating ? 'wait' : 'pointer',
                appearance: 'none', WebkitAppearance: 'none',
                backgroundImage: `url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='10' height='10' viewBox='0 0 20 20' fill='none'><path d='M5 7l5 5 5-5' stroke='${encodeURIComponent(palette.fg)}' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'/></svg>")`,
                backgroundRepeat: 'no-repeat',
                backgroundPosition: 'right 8px center',
              }}
            >
              <option value="pending"     disabled={complaint.status === 'pending'}     style={{ background: '#fff', color: complaint.status === 'pending'     ? '#aaa' : '#1a1a1a' }}>{t('pending', 'Pending')}</option>
              <option value="in_progress" disabled={complaint.status === 'in_progress'} style={{ background: '#fff', color: complaint.status === 'in_progress' ? '#aaa' : '#1a1a1a' }}>{t('in_progress', 'In Progress')}</option>
              <option value="resolved"    disabled={complaint.status === 'resolved'}    style={{ background: '#fff', color: complaint.status === 'resolved'    ? '#aaa' : '#1a1a1a' }}>{t('resolved', 'Resolved')}</option>
              <option value="rejected"    disabled={complaint.status === 'rejected'}    style={{ background: '#fff', color: complaint.status === 'rejected'    ? '#aaa' : '#1a1a1a' }}>{t('rejected', 'Rejected')}</option>
            </select>
            {statusError && (
              <p role="alert" style={{ margin: 0, fontSize: 12, color: '#a32d2d', textAlign: 'right' }}>
                {statusError}
              </p>
            )}
          </div>
        </div>
      </Card>

      <div
        // Responsive: two-column on wide screens, stacks on narrow viewports.
        style={{
          display: 'grid',
          gridTemplateColumns: isNarrow ? 'minmax(0, 1fr)' : 'minmax(0, 2fr) minmax(0, 1fr)',
          gap: 16,
          alignItems: 'start',
        }}
      >
        {/* ── Left column: description, location, attachment, thread ─────────── */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16, minWidth: 0 }}>

          {/* Description */}
          <Card>
            <SectionTitle>{t('description', 'Description')}</SectionTitle>
            <p style={{ margin: 0, color: '#333', whiteSpace: 'pre-wrap', lineHeight: 1.6 }}>
              {complaint.description}
            </p>
          </Card>

          {/* Location — moved from sidebar to left column for better balance */}
          <Card>
            <SectionTitle>{t('location', 'Location')}</SectionTitle>
            <p style={{ margin: 0, fontSize: 13, color: '#333', lineHeight: 1.5 }}>
              {complaint.location || '-'}
            </p>
          </Card>

          {/* Attachment (submitted by the resident — not resolution evidence) */}
          {complaint.attachment && (
            <Card>
              <SectionTitle>{t('attachment', 'Attachment')}</SectionTitle>
              {/\.(jpe?g|png|gif|webp|bmp)(\?.*)?$/i.test(complaint.attachment) ? (
                <img
                  src={complaint.attachment}
                  alt={t('attachment', 'Attachment')}
                  onClick={() => window.open(complaint.attachment, '_blank', 'noopener,noreferrer')}
                  style={{
                    maxHeight: 200, maxWidth: '100%', display: 'block',
                    borderRadius: 8, border: '1px solid #eceae4',
                    cursor: 'pointer', transition: 'opacity 0.15s',
                  }}
                  onMouseEnter={(e) => (e.currentTarget.style.opacity = '0.8')}
                  onMouseLeave={(e) => (e.currentTarget.style.opacity = '1')}
                />
              ) : (
                <a
                  href={complaint.attachment}
                  target="_blank"
                  rel="noopener noreferrer"
                  style={{ fontSize: 13, color: '#1a4fa0', fontWeight: 500 }}
                >
                  {t('view_attachment', 'View Attachment')}
                </a>
              )}
            </Card>
          )}

          {/* Response thread */}
          <Card>
            <SectionTitle>
              {t('response_thread', 'Response Thread')} {responses.length > 0 && `(${responses.length})`}
            </SectionTitle>

            {responses.length === 0 ? (
              <p style={{ margin: 0, fontSize: 12, color: '#888780', fontStyle: 'italic' }}>
                {t('no_responses_hint', 'No responses yet.')}
              </p>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                {responses.map((r) => {
                  const adminName = r.admin?.name || 'Admin';
                  return (
                    <div
                      key={r.id}
                      style={{
                        background: '#f8f7f4',
                        border: '1px solid #eceae4',
                        borderRadius: 8,
                        padding: 12,
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6, gap: 8, flexWrap: 'wrap' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          <Avatar initials={initialsOf(adminName)} size={26} />
                          <span style={{ fontSize: 12, fontWeight: 600, color: '#1a1a1a' }}>
                            {adminName}
                          </span>
                        </div>
                        <span style={{ fontSize: 11, color: '#888780' }}>
                          {new Date(r.created_at).toLocaleString()}
                        </span>
                      </div>
                      <p style={{ margin: 0, fontSize: 13, color: '#333', whiteSpace: 'pre-wrap', lineHeight: 1.5 }}>
                        {r.message}
                      </p>
                      {r.photos?.length > 0 && (
                        <PhotoStrip
                          label={t('resolution_evidence', 'Resolution evidence')}
                          photos={r.photos.map((p) => ({ key: p.id, src: p.url, alt: p.original_name }))}
                        />
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            {/* New response form */}
            <div style={{ marginTop: 16, paddingTop: 16, borderTop: '1px solid #eceae4' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap', marginBottom: 10 }}>
                <div style={{ fontSize: 12, fontWeight: 600, color: '#888780', textTransform: 'uppercase', letterSpacing: 0.4 }}>
                  {t('add_response', 'Add a Response')}
                </div>

                {/* ADP2 V2 — UC035 Suggest Reply */}
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <select
                    aria-label={t('draft_language', 'Draft language')}
                    title={t('draft_language', 'Draft language')}
                    value={draftLang}
                    disabled={drafting}
                    onChange={(e) => setDraftLang(e.target.value)}
                    style={{
                      fontSize: 11, padding: '5px 6px', borderRadius: 6,
                      border: '1px solid #d3d1c7', background: '#fff', color: '#333', fontFamily: 'inherit',
                    }}
                  >
                    {/* Fixed Malay labels in both UI languages */}
                    <option value="ms">Bahasa Melayu</option>
                    <option value="en">Bahasa Inggeris</option>
                  </select>
                  <Btn small onClick={handleSuggestReply} disabled={drafting || submitting}>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                      {drafting ? <Spinner /> : <SparkleIcon />}
                      {drafting ? t('generating_draft', 'Generating draft...') : t('suggest_reply', 'Suggest Reply')}
                    </span>
                  </Btn>
                </div>
              </div>

              <textarea
                value={newResponse}
                disabled={drafting}
                onChange={(e) => { setNewResponse(e.target.value); if (e.target.value.trim()) setResponseError(''); }}
                rows={isNarrow ? 6 : 5}
                placeholder={t('placeholder_response', 'Type your response...')}
                style={{
                  width: '100%', padding: 10, fontSize: 13,
                  border: responseError ? '1px solid #ef4444' : '1px solid #d3d1c7',
                  borderRadius: 7,
                  fontFamily: 'inherit', resize: 'vertical', boxSizing: 'border-box',
                  background: drafting ? '#f8f7f4' : '#fff',
                }}
              />
              {responseError && (
                <p role="alert" style={{ margin: '4px 0 0', fontSize: 12, color: '#a32d2d' }}>{responseError}</p>
              )}
              {draftError && (
                <p role="alert" style={{ margin: '4px 0 0', fontSize: 12, color: '#854f0b' }}>{draftError}</p>
              )}
              {draftInfo && !draftError && (
                <p style={{ margin: '4px 0 0', fontSize: 12, color: '#1a4fa0' }}>{draftInfo}</p>
              )}

              {/* ADP2 V2 — Resolution photos */}
              <div style={{ marginTop: 12 }}>
                <input
                  ref={fileInputRef}
                  id="resolution-photos"
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  multiple
                  onChange={(e) => { addPhotos(e.target.files); e.target.value = ''; }}
                  style={{ display: 'none' }}
                />
                <label
                  htmlFor="resolution-photos"
                  style={{
                    display: 'inline-flex', alignItems: 'center', gap: 6,
                    padding: '6px 12px', fontSize: 12, fontWeight: 500,
                    border: '1px dashed #b4b2a9', borderRadius: 7,
                    color: '#1a4fa0', background: '#f8f7f4',
                    cursor: photos.length >= MAX_PHOTOS ? 'not-allowed' : 'pointer',
                    opacity: photos.length >= MAX_PHOTOS ? 0.5 : 1,
                    pointerEvents: photos.length >= MAX_PHOTOS ? 'none' : 'auto',
                  }}
                >
                  <CameraIcon /> {t('attach_photos', 'Attach photos')} ({photos.length}/{MAX_PHOTOS})
                </label>
                <p style={{ margin: '6px 0 0', fontSize: 11, color: '#888780' }}>
                  {t('resolution_photos_hint', 'JPG, PNG or WEBP. Up to 5 photos, max 5MB each. At least one photo is required before marking a complaint as Resolved.')}
                </p>
                {photoError && (
                  <p role="alert" style={{ margin: '4px 0 0', fontSize: 12, color: '#a32d2d' }}>{photoError}</p>
                )}
                {photos.length > 0 && (
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 10 }}>
                    {photos.map((p, i) => (
                      <div key={p.preview} style={{ position: 'relative' }}>
                        <img
                          src={p.preview}
                          alt={p.file.name}
                          style={{ width: 84, height: 84, objectFit: 'cover', borderRadius: 7, border: '1px solid #eceae4', display: 'block' }}
                        />
                        <button
                          type="button"
                          onClick={() => removePhoto(i)}
                          aria-label={t('remove_photo', 'Remove photo')}
                          title={t('remove_photo', 'Remove photo')}
                          style={{
                            position: 'absolute', top: -6, right: -6,
                            width: 20, height: 20, borderRadius: '50%',
                            border: '1px solid #eecaca', background: '#fff', color: '#a32d2d',
                            fontSize: 12, lineHeight: '16px', cursor: 'pointer', padding: 0,
                          }}
                        >×</button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 12 }}>
                <Btn small primary onClick={submitResponse} disabled={submitting || drafting}>
                  {submitting ? t('loading', 'Loading...') : t('append_response', 'Append Response')}
                </Btn>
              </div>
            </div>
          </Card>
        </div>

        {/* ── Right column: metadata sidebar (Location removed; now in left column) ── */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16, minWidth: 0 }}>
          <Card>
            <SectionTitle>{t('submitter', 'Submitter')}</SectionTitle>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <Avatar initials={initialsOf(submitter.name || '?')} size={36} />
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: 13, fontWeight: 600, color: '#1a1a1a' }}>
                  {submitter.name || 'Unknown'}
                </div>
                <div style={{ fontSize: 11, color: '#888780', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                  {submitter.email || submitter.phoneNo || ''}
                </div>
              </div>
            </div>
          </Card>

          {/* ADP2 V2 — Urgency level */}
          <Card>
            <SectionTitle>{t('urgency', 'Urgency')}</SectionTitle>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: 8 }}>
              <UrgencyBadge level={priority} label={URGENCY_LABELS[priority]} />
              <select
                aria-label={t('urgency', 'Urgency')}
                value={priority}
                disabled={priorityUpdating}
                onChange={(e) => handlePriorityChange(e.target.value)}
                style={{
                  fontSize: 12, padding: '5px 8px', borderRadius: 7,
                  border: '1px solid #d3d1c7', background: '#fff', color: '#1a1a1a',
                  cursor: priorityUpdating ? 'wait' : 'pointer', fontFamily: 'inherit',
                }}
              >
                <option value="High">{URGENCY_LABELS.High}</option>
                <option value="Medium">{URGENCY_LABELS.Medium}</option>
                <option value="Low">{URGENCY_LABELS.Low}</option>
              </select>
            </div>
            {prioritySourceText && (
              <MetaRow
                label={prioritySourceText}
                value={complaint.priority_updated_at ? new Date(complaint.priority_updated_at).toLocaleString() : ''}
              />
            )}
            {priorityError && (
              <p role="alert" style={{ margin: '4px 0 0', fontSize: 12, color: '#a32d2d' }}>{priorityError}</p>
            )}
            <p style={{ margin: '6px 0 0', fontSize: 11, color: '#aaa89e' }}>
              {t('urgency_internal_hint', 'Internal only. Not shown to the complainant.')}
            </p>
          </Card>

          <Card>
            <SectionTitle>{t('categorisation', 'Categorisation')}</SectionTitle>
            <MetaRow label={t('complaint_category', 'Complaint Category')} value={complaint.category} />
            <MetaRow
              label={t('resolution_photos', 'Resolution Photos')}
              value={hasResolutionPhoto ? `✓ ${t('resolution_photo_attached', 'Resolution photo attached')}` : '-'}
            />
          </Card>

          <Card>
            <SectionTitle>{t('timestamps', 'Timestamps')}</SectionTitle>
            <MetaRow label={t('submitted_at', 'Submitted at')}     value={new Date(complaint.created_at).toLocaleString()} />
            <MetaRow label={t('last_updated', 'Last Updated Status')}    value={new Date(complaint.updated_at).toLocaleString()} />
          </Card>
        </div>
      </div>

      {/* ADP2 V2 — in-app confirmation before an AI draft replaces typed text
          (same style as the admin Confirm Delete dialog) */}
      {confirmReplaceOpen && (
        <div
          onMouseDown={(e) => e.target === e.currentTarget && setConfirmReplaceOpen(false)}
          style={{
            position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.35)',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            zIndex: 2000, padding: 16,
          }}
        >
          <div role="dialog" aria-modal="true" aria-labelledby="replace-draft-title">
            <Card style={{ width: 380, maxWidth: '90vw', textAlign: 'center' }}>
              <div style={{
                width: 40, height: 40, borderRadius: '50%', margin: '0 auto 12px',
                background: '#e8f0fb', color: '#1a4fa0',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
              }}>
                <SparkleIcon size={18} />
              </div>
              <h3 id="replace-draft-title" style={{ margin: '0 0 8px', fontSize: 16, fontWeight: 600, color: '#1a1a1a' }}>
                {t('ai_draft_replace_title', 'Replace your text?')}
              </h3>
              <p style={{ margin: '0 0 20px', fontSize: 13, color: '#6b7280', lineHeight: 1.5 }}>
                {t('ai_draft_replace_confirm', 'Replace the text you have typed with the AI draft?')}
              </p>
              <div style={{ display: 'flex', justifyContent: 'center', gap: 8 }}>
                <Btn small onClick={() => setConfirmReplaceOpen(false)}>{t('cancel', 'Cancel')}</Btn>
                <Btn small primary onClick={generateDraft}>{t('replace', 'Replace')}</Btn>
              </div>
            </Card>
          </div>
        </div>
      )}
    </div>
  );
}

/* ── Helper components ───────────────────────────────────────────────── */

function BackButton({ onClick, label }) {
  return (
    <button
      onClick={onClick}
      style={{
        display: 'inline-flex', alignItems: 'center', gap: 6,
        background: 'transparent', border: 'none', cursor: 'pointer',
        color: '#1a4fa0', fontSize: 13, fontWeight: 500,
        padding: '4px 0', marginBottom: 14,
      }}
    >
      <svg width="14" height="14" viewBox="0 0 20 20" fill="none">
        <path d="M12 5l-5 5 5 5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      {label || 'Back to Complaints'}
    </button>
  );
}

function SectionTitle({ children }) {
  return (
    <div style={{ fontSize: 12, fontWeight: 600, color: '#888780', marginBottom: 10, textTransform: 'uppercase', letterSpacing: 0.4 }}>
      {children}
    </div>
  );
}

function MetaRow({ label, value }) {
  return (
    <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, fontSize: 12, marginBottom: 6 }}>
      <span style={{ color: '#888780' }}>{label}</span>
      <span style={{ color: '#333', fontWeight: 500, textAlign: 'right' }}>{value || '-'}</span>
    </div>
  );
}

/* Thumbnails of admin resolution photos; click opens the full image */
function PhotoStrip({ label, photos }) {
  return (
    <div style={{ marginTop: 10 }}>
      <div style={{ fontSize: 11, fontWeight: 600, color: '#3b6d11', marginBottom: 6 }}>{label}</div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
        {photos.map((p) => (
          <a key={p.key} href={p.src} target="_blank" rel="noopener noreferrer">
            <img
              src={p.src}
              alt={p.alt || label}
              style={{ width: 96, height: 96, objectFit: 'cover', borderRadius: 7, border: '1px solid #c7dfaa', display: 'block' }}
            />
          </a>
        ))}
      </div>
    </div>
  );
}

function Spinner() {
  return (
    <span
      aria-hidden="true"
      style={{
        width: 11, height: 11, borderRadius: '50%',
        border: '2px solid currentColor', borderTopColor: 'transparent',
        display: 'inline-block', animation: 'adminSpin 0.8s linear infinite',
      }}
    >
      <style>{'@keyframes adminSpin { to { transform: rotate(360deg); } }'}</style>
    </span>
  );
}

function SparkleIcon({ size = 12 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9L12 3z" />
    </svg>
  );
}

function CameraIcon() {
  return (
    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z" />
      <circle cx="12" cy="13" r="4" />
    </svg>
  );
}

export default AdminComplaintDetails;
