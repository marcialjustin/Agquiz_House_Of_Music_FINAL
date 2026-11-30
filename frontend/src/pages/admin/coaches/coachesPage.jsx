import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { api } from '../../../services/api.js';
import './coachesPage.css';

const INSTRUMENTS = ['Drums', 'Piano', 'Voice', 'Guitar', 'Bass'];
const PAGE_SIZE = 5;

function Pagination({ total, page, onPage }) {
  const totalPages = Math.ceil(total / PAGE_SIZE) || 1;
  return (
    <div className="co__pagination">
      <span className="co__paginfo">{total === 0 ? 'No records' : `Page ${page} of ${totalPages}`}</span>
      <div className="co__pagbtns">
        <button aria-label="Previous page" className="co__pagbtn" disabled={page <= 1} onClick={() => onPage(page - 1)}>‹</button>
        <button aria-label="Next page" className="co__pagbtn" disabled={page >= totalPages} onClick={() => onPage(page + 1)}>›</button>
      </div>
    </div>
  );
}

function daysLeft(isoDate) {
  if (!isoDate) return 0;
  return Math.max(0, Math.ceil((new Date(isoDate) - Date.now()) / 86400000));
}

function fmtDate(iso) {
  if (!iso) return '—';
  return new Date(iso).toLocaleDateString('en-PH', { month: 'short', day: 'numeric', year: 'numeric' });
}

function StatusBadge({ coach }) {
  if (coach.status === 'active') return <span className="co__badge co__badge--green">Active</span>;
  if (coach.status === 'invited') return <span className="co__badge co__badge--blue">Invited · {daysLeft(coach.inviteExpiresAt)}d left</span>;
  if (coach.status === 'expired') return <span className="co__badge co__badge--red">Invite expired</span>;
  return <span className="co__badge co__badge--grey">Inactive</span>;
}

function Toggle({ checked, onChange, label }) {
  return (
    <label className="co__toggle" aria-label={label}>
      <input type="checkbox" checked={checked} onChange={onChange} />
      <span className="co__track"><span className="co__thumb" /></span>
    </label>
  );
}

export default function CoachesPage() {
  const [params] = useSearchParams();
  const focusCoachId = params.get('coachId') || '';
  const [coaches, setCoaches] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [flash, setFlash] = useState('');
  const [inviteBanner, setInviteBanner] = useState(null);

  // Add form state
  const [form, setForm] = useState({ fullName: '', email: '', instruments: [], inBand: true });
  const [formError, setFormError] = useState('');
  const [sending, setSending] = useState(false);
  const [addFormOpen, setAddFormOpen] = useState(false);
  const [page, setPage] = useState(1);

  // Per-coach confirm state
  const [confirm, setConfirm] = useState(null); // { id, type: 'deactivate'|'reactivate' }

  const set = k => e => setForm(f => ({ ...f, [k]: e.target.value }));

  const load = useCallback(() => {
    setLoading(true);
    api.get('/admin/coaches')
      .then(d => {
        setCoaches(d.coaches);
        const index = d.coaches.findIndex(coach => String(coach.id) === focusCoachId);
        if (index >= 0) setPage(Math.floor(index / PAGE_SIZE) + 1);
      })
      .catch(e => setError(e.message))
      .finally(() => setLoading(false));
  }, [focusCoachId]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    if (!flash) return undefined;
    const timeoutId = window.setTimeout(() => setFlash(''), 5000);
    return () => window.clearTimeout(timeoutId);
  }, [flash]);
  useEffect(() => {
    const index = coaches.findIndex(coach => String(coach.id) === focusCoachId);
    if (!focusCoachId || index < (page - 1) * PAGE_SIZE || index >= page * PAGE_SIZE) return;
    document.getElementById(`admin-coach-${focusCoachId}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }, [coaches, focusCoachId, page]);

  const toggleInstrument = inst => {
    setForm(f => ({
      ...f,
      instruments: f.instruments.includes(inst)
        ? f.instruments.filter(i => i !== inst)
        : [...f.instruments, inst]
    }));
  };

  const sendInvite = async () => {
    setFormError(''); setFlash(''); setInviteBanner(null);
    if (!form.fullName.trim()) return setFormError('Enter the coach\'s full name.');
    if (!form.email.trim()) return setFormError('Enter a valid email address.');
    if (!form.instruments.length) return setFormError('Choose at least one instrument.');
    setSending(true);
    try {
      const res = await api.post('/admin/coaches', { ...form });
      setInviteBanner({
        name: res.coach.name,
        email: res.coach.email,
        expires: res.inviteExpiresAt,
        link: res.inviteLink,
        emailSent: res.emailSent
      });
      setForm({ fullName: '', email: '', instruments: [], inBand: true });
      setAddFormOpen(false);
      load();
    } catch (e) { setFormError(e.message); } finally { setSending(false); }
  };

  const resendInvite = async coach => {
    setError(''); setFlash(''); setInviteBanner(null);
    try {
      const res = await api.post(`/admin/coaches/${coach.id}/invite`);
      setInviteBanner({
        name: res.coach.name,
        email: res.coach.email,
        expires: res.inviteExpiresAt,
        link: res.inviteLink,
        emailSent: res.emailSent
      });
      load();
    } catch (e) { setError(e.message); }
  };

  const copyLink = link => {
    navigator.clipboard.writeText(link).then(() => setFlash('Invite link copied to clipboard.'));
  };

  const patchCoach = async (id, body) => {
    setError(''); setFlash('');
    try {
      await api.patch(`/admin/coaches/${id}`, body);
      setFlash('Coach updated.');
      load();
    } catch (e) { setError(e.message); }
  };

  const confirmAction = async () => {
    if (!confirm) return;
    const { id, type } = confirm;
    setConfirm(null);
    if (type === 'deactivate') await patchCoach(id, { isActive: false });
    if (type === 'reactivate') await patchCoach(id, { isActive: true });
  };

  const totalPages = Math.ceil(coaches.length / PAGE_SIZE) || 1;
  const currentPage = Math.min(page, totalPages);
  const pagedCoaches = coaches.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);

  return (
    <div className="co">
      <div className="co__eyebrow">Coaches</div>
      <h1>Coaches</h1>
      <p className="co__sub">Add coaches and manage their band membership and status.</p>

      {error && <p className="co__alert" role="alert">{error}</p>}
      {flash && <p className="co__flash app-toast" role="status" aria-live="polite">{flash}</p>}

      {inviteBanner && (
        <div className="co__banner">
          <div>
            <b>Invite {inviteBanner.emailSent ? 'sent' : 'ready'} for {inviteBanner.name} ({inviteBanner.email})</b>
            <span> — expires {fmtDate(inviteBanner.expires)}</span>
          </div>
          {!inviteBanner.emailSent && inviteBanner.link && (
            <div className="co__bannerlink">
              Email is not configured. Copy and send this link manually:
              <code className="co__code">{inviteBanner.link}</code>
              <button className="co__btn" onClick={() => copyLink(inviteBanner.link)}>Copy link</button>
            </div>
          )}
          <button className="co__bannerclose" onClick={() => setInviteBanner(null)} aria-label="Dismiss">✕</button>
        </div>
      )}

      {/* Add coach form */}
      <section className="co__card co__form">
        <h2 className="co__formheading">
          <button
            type="button"
            className="co__formtoggle"
            aria-expanded={addFormOpen}
            aria-controls="co-add-coach-form"
            onClick={() => setAddFormOpen(open => !open)}>
            <span className="co__formtogglecopy">
              <span className="co__formtogglelabel">Add a Coach</span>
              <span className="co__formtogglehint">Invite a coach and set their studio band membership.</span>
            </span>
            <span className="co__formtoggleicon" aria-hidden="true">{addFormOpen ? '−' : '+'}</span>
          </button>
        </h2>
        <div id="co-add-coach-form" className="co__formbody" hidden={!addFormOpen}>
          <div className="co__formgrid">
            <label>Full name
              <input value={form.fullName} onChange={set('fullName')} placeholder="e.g. Juan dela Cruz" />
            </label>
            <label>Email
              <input type="email" value={form.email} onChange={set('email')} placeholder="coach@example.com" />
            </label>
          </div>
          <div className="co__formsection">
            <span className="co__formlabel">Instruments</span>
            <div className="co__instpills">
              {INSTRUMENTS.map(inst => (
                <button key={inst} type="button"
                  className={`co__instpill ${form.instruments.includes(inst) ? 'on' : ''}`}
                  onClick={() => toggleInstrument(inst)}>
                  {inst}
                </button>
              ))}
            </div>
          </div>
          <label className="co__inbandrow">
            <input type="checkbox" checked={form.inBand} onChange={e => setForm(f => ({ ...f, inBand: e.target.checked }))} />
            In the studio band
          </label>
          {formError && <p className="co__alert" role="alert">{formError}</p>}
          <div className="co__formacts">
            <button className="co__btn co__btn--p" onClick={sendInvite} disabled={sending}>
              {sending ? 'Sending…' : 'Send invite'}
            </button>
          </div>
        </div>
      </section>

      {/* Coach list */}
      <section className="co__card co__table">
        <div className="co__row co__row--head">
          <span>Coach</span><span>Instruments</span><span>Band</span><span>Status</span><span />
        </div>
        {loading && <div className="co__empty">Loading coaches…</div>}
        {!loading && coaches.length === 0 && <div className="co__empty">No coaches yet. Add one above.</div>}
        {pagedCoaches.map((c, index) => (
          <div key={c.id} id={`admin-coach-${c.id}`} className={String(c.id) === focusCoachId ? 'co__notification-target' : ''}>
            <div className={`co__row ${index === pagedCoaches.length - 1 ? 'co__row--last-content' : ''}`}>
              <div>
                <b>{c.name}</b>
                <small>{c.email}</small>
              </div>
              <div className="co__insts">
                {c.instruments.length ? c.instruments.map(i => <span key={i} className="co__instchip">{i}</span>) : <span className="co__muted">—</span>}
              </div>
              <div>
                <Toggle
                  checked={c.inBand}
                  label={`${c.name} in band`}
                  onChange={() => patchCoach(c.id, { inBand: !c.inBand })}
                />
              </div>
              <div><StatusBadge coach={c} /></div>
              <div className="co__acts">
                {c.status === 'active' && (
                  <button className="co__btn co__btn--d" onClick={() => setConfirm({ id: c.id, type: 'deactivate' })}>
                    Deactivate
                  </button>
                )}
                {c.status === 'inactive' && (
                  <button className="co__btn" onClick={() => setConfirm({ id: c.id, type: 'reactivate' })}>
                    Reactivate
                  </button>
                )}
                {(c.status === 'invited' || c.status === 'expired') && (
                  <div className="co__acts">
                    {c.status === 'invited' && (
                      <button className="co__btn" onClick={() => copyLink(`${window.location.origin}/set-password/`)}>
                        Copy link
                      </button>
                    )}
                    <button className="co__btn co__btn--p" onClick={() => resendInvite(c)}>
                      Resend invite
                    </button>
                  </div>
                )}
              </div>
            </div>
            {confirm?.id === c.id && confirm.type === 'deactivate' && (
              <div className="co__strip co__strip--warn">
                <div>
                  <b>Deactivate {c.name}?</b>
                  <small>They will not be able to log in. Any upcoming lessons and band bookings will need a new coach.</small>
                </div>
                <div className="co__acts">
                  <button className="co__btn" onClick={() => setConfirm(null)}>Cancel</button>
                  <button className="co__btn co__btn--dr" onClick={confirmAction}>Yes, deactivate</button>
                </div>
              </div>
            )}
            {confirm?.id === c.id && confirm.type === 'reactivate' && (
              <div className="co__strip co__strip--warn">
                <div>
                  <b>Reactivate {c.name}?</b>
                  <small>They will be able to log in again.</small>
                </div>
                <div className="co__acts">
                  <button className="co__btn" onClick={() => setConfirm(null)}>Cancel</button>
                  <button className="co__btn co__btn--p" onClick={confirmAction}>Yes, reactivate</button>
                </div>
              </div>
            )}
          </div>
        ))}
        {!loading && Array.from(
          { length: Math.max(0, PAGE_SIZE - pagedCoaches.length - (coaches.length === 0 ? 1 : 0)) },
          (_, index) => <div key={`coach-placeholder-${index}`} className="co__row co__row--placeholder" aria-hidden="true" />
        )}
      </section>
      {!loading && <Pagination total={coaches.length} page={currentPage} onPage={setPage} />}
    </div>
  );
}