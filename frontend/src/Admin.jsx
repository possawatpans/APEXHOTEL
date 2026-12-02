import { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { supabase } from './supabaseClient';
import { useAuth, AuthForm } from './Auth';
import './Admin.css';

const PAGE = 50;
// ชื่อตารางที่เห็นเต็มใน Table Editor ถ้าตารางที่ชื่อถูกตัด (…) ไม่อยู่ในนี้ ให้พิมพ์ชื่อจริงในช่อง "Open table" ที่แถบซ้าย
const GROUPS = {
  Hotel: ['room_bookings', 'car_bookings', 'rooms', 'room_types', 'customers', 'payments', 'promotions', 'reviews'],
  Dining: ['room_service_orders', 'order_details', 'menu_items', 'categories'],
  Tours: ['tour_bookings', 'tour_packages', 'tour_guides'],
  System: ['staff', 'chat_logs'],
  Views: ['view_room_bookings', 'view_available_rooms', 'view_all_reviews', 'view_tour_bookings'],
};
const STATUS_BY = {
  rooms: ['available', 'occupied', 'maintenance'],
  room_service_orders: ['pending', 'preparing', 'delivered', 'cancelled'],
  tour_guides: ['active', 'on_leave'],
  promotions: ['active', 'expired'],
  payments: ['pending', 'paid', 'refunded', 'failed'],
};
const GEN_STATUS = ['pending', 'confirmed', 'checked_in', 'completed', 'cancelled'];
const ISO = /^\d{4}-\d\d-\d\dT/;
const thb = (n) => '฿' + Number(n).toLocaleString();

export default function Admin() {
  const { session, isAdmin } = useAuth();
  if (session === undefined || (session && isAdmin === null)) return <div className="ad-center muted">Loading…</div>;
  if (!session) return (
    <div className="ad-center"><div className="panel ad-login">
      <div className="brand"><b>APEX</b><small>CONCIERGE CONSOLE</small></div>
      <AuthForm /><Link to="/" className="muted ad-back">← กลับหน้าเว็บ</Link>
    </div></div>
  );
  if (!isAdmin) return (
    <div className="ad-center"><div className="panel ad-login">
      <p>บัญชี <b>{session.user.email}</b> ไม่มีสิทธิ์เข้าหน้านี้</p>
      <button className="btn ghost" onClick={() => supabase.auth.signOut()}>SIGN OUT</button>
      <Link to="/" className="muted ad-back">← กลับหน้าเว็บ</Link>
    </div></div>
  );
  return <Dashboard user={session.user} />;
}

function Dashboard({ user }) {
  const [extra, setExtra] = useState(() => { try { return JSON.parse(localStorage.getItem('apex_tabs') || '[]'); } catch { return []; } });
  const [tab, setTab] = useState('room_bookings');
  const [rows, setRows] = useState([]);
  const [count, setCount] = useState(0);
  const [page, setPage] = useState(0);
  const [q, setQ] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [stats, setStats] = useState(null);
  const [name, setName] = useState('');

  const isView = tab.startsWith('view_');
  const cols = rows[0] ? Object.keys(rows[0]).filter((c) => !/password/i.test(c)) : []; // ไม่แสดงคอลัมน์รหัสผ่าน
  const pk = cols[0];

  const load = useCallback(async () => {
    setBusy(true); setErr('');
    const probe = await supabase.from(tab).select('*').limit(1); // ดูชื่อคอลัมน์แรก เพื่อใช้เรียงข้อมูลและอัปเดตแถว
    if (probe.error) { setErr(probe.error.message); setRows([]); setCount(0); setBusy(false); return; }
    const key = probe.data[0] ? Object.keys(probe.data[0])[0] : null;
    let qy = supabase.from(tab).select('*', { count: 'exact' });
    if (key) qy = qy.order(key, { ascending: false });
    const { data, error, count: c } = await qy.range(page * PAGE, page * PAGE + PAGE - 1);
    if (error) setErr(error.message); else { setRows(data); setCount(c ?? data.length); }
    setBusy(false);
  }, [tab, page]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => { setPage(0); setQ(''); }, [tab]);
  useEffect(() => {
    supabase.from('rooms').select('status').then(({ data }) => {
      if (!data) return;
      const s = { total: data.length }; data.forEach((r) => { s[r.status] = (s[r.status] || 0) + 1; }); setStats(s);
    });
  }, []);

  const addTab = (e) => {
    e.preventDefault();
    const n = name.trim();
    if (!/^[a-z0-9_]+$/i.test(n)) return;
    const next = [...new Set([...extra, n])];
    setExtra(next); localStorage.setItem('apex_tabs', JSON.stringify(next)); setTab(n); setName('');
  };

  const setStatus = async (r, status) => {
    const { error } = await supabase.from(tab).update({ status }).eq(pk, r[pk]);
    if (error) setErr(error.message); else load();
  };

  const editCell = async (r, k) => {
    if (isView || k === pk || (r[k] && typeof r[k] === 'object')) return;
    const v = window.prompt(`แก้ไข ${k}`, r[k] ?? '');
    if (v === null) return;
    const { error } = await supabase.from(tab).update({ [k]: typeof r[k] === 'number' ? Number(v) : v }).eq(pk, r[pk]);
    if (error) setErr(error.message); else load();
  };
  const delRow = async (r) => {
    if (!window.confirm(`ลบแถว ${pk} = ${r[pk]} ?`)) return;
    const { error } = await supabase.from(tab).delete().eq(pk, r[pk]);
    if (error) setErr(error.message); else load();
  };

  const statusOpts = (cur) => [...new Set([...(STATUS_BY[tab] || GEN_STATUS), ...rows.map((r) => r.status), cur])].filter(Boolean);

  const cell = (r, k) => {
    const v = r[k];
    if (v == null) return '—';
    if (k === 'status' && !isView) return <select className={`ad-st s-${v}`} value={v} onChange={(e) => setStatus(r, e.target.value)}>{statusOpts(v).map((s) => <option key={s}>{s}</option>)}</select>;
    if (typeof v === 'object') return JSON.stringify(v);
    if (typeof v === 'string' && ISO.test(v)) return new Date(v).toLocaleString('th-TH', { dateStyle: 'medium', timeStyle: 'short' });
    if (typeof v === 'string' && /^https?:\/\/.+\.(jpe?g|png|webp)|images\.unsplash/i.test(v)) return <img className="ad-thumb" src={v} alt="" />;
    if (typeof v === 'number' && /price|amount|total|cost|fee/i.test(k)) return thb(v);
    return String(v);
  };

  const shown = rows.filter((r) => JSON.stringify(r).toLowerCase().includes(q.toLowerCase()));
  const exportCsv = () => {
    const esc = (v) => `"${(v == null ? '' : typeof v === 'object' ? JSON.stringify(v) : String(v)).replace(/"/g, '""')}"`;
    const csv = [cols.join(','), ...shown.map((r) => cols.map((c) => esc(r[c])).join(','))].join('\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob(['\ufeff' + csv], { type: 'text/csv' })); a.download = `${tab}.csv`; a.click();
  };

  const groups = extra.length ? { ...GROUPS, Custom: extra } : GROUPS;
  const pages = Math.max(1, Math.ceil(count / PAGE));

  return (
    <div className="ad">
      <header className="ad-top">
        <div className="brand"><b>APEX</b><small>CONCIERGE CONSOLE</small></div>
        <div className="ad-user"><span className="muted">{user.email}</span><Link to="/editor" className="btn fill">TABLE DATA EDITOR</Link><Link to="/" className="btn ghost">VIEW SITE</Link><button className="btn ghost" onClick={() => supabase.auth.signOut()}>SIGN OUT</button></div>
      </header>

      {stats && (
        <div className="ad-stats">
          <div><small>TOTAL ROOMS</small><b>{stats.total}</b></div>
          <div><small>AVAILABLE</small><b>{stats.available || 0}</b></div>
          <div><small>OCCUPIED</small><b>{stats.occupied || 0}</b></div>
          <div><small>MAINTENANCE</small><b>{stats.maintenance || 0}</b></div>
        </div>
      )}

      <div className="ad-grid">
        <aside className="ad-side">
          {Object.entries(groups).map(([g, list]) => (
            <div key={g}><small>{g.toUpperCase()}</small>
              {list.map((t) => <button key={t} className={t === tab ? 'on' : ''} onClick={() => setTab(t)}>{t}</button>)}
            </div>
          ))}
          <form onSubmit={addTab} className="ad-add"><input placeholder="Open table…" value={name} onChange={(e) => setName(e.target.value)} /><button className="btn ghost">+</button></form>
        </aside>

        <main>
          <div className="ad-bar">
            <h3>{tab} <i>{count} records{isView && ' · read-only view'}</i></h3>
            <div className="ad-tools">
              <input placeholder="ค้นหาในหน้านี้…" value={q} onChange={(e) => setQ(e.target.value)} />
              <button className="btn ghost" onClick={load}>{busy ? '…' : 'REFRESH'}</button>
              <button className="btn ghost" onClick={exportCsv} disabled={!rows.length}>EXPORT CSV</button>
            </div>
          </div>
          {!isView && <p className="muted" style={{fontSize:'.78rem',marginBottom:'.6rem'}}>ดับเบิลคลิกที่ช่องเพื่อแก้ไขค่า · ปุ่ม ✕ เพื่อลบแถว</p>}
          {err && <p className="ad-err">⚠ {err}{/does not exist|schema cache/i.test(err) && ' — ชื่อตารางไม่ตรง ลองพิมพ์ชื่อจริงที่ช่อง Open table'}</p>}
          <div className="ad-wrap">
            <table>
              <thead><tr>{cols.map((c) => <th key={c}>{c}</th>)}{!isView && <th />}</tr></thead>
              <tbody>
                {shown.map((r, i) => <tr key={r[pk] ?? i}>{cols.map((c) => <td key={c} onDoubleClick={() => editCell(r, c)}>{cell(r, c)}</td>)}{!isView && <td><button className="ad-del" onClick={() => delRow(r)}>✕</button></td>}</tr>)}
                {!shown.length && <tr><td className="muted ad-empty" colSpan={cols.length || 1}>{busy ? 'Loading…' : 'ไม่มีข้อมูล (หรือ RLS ไม่อนุญาตให้อ่าน)'}</td></tr>}
              </tbody>
            </table>
          </div>
          <div className="ad-pager">
            <button className="btn ghost" disabled={page === 0} onClick={() => setPage(page - 1)}>← PREV</button>
            <span className="muted">Page {page + 1} / {pages}</span>
            <button className="btn ghost" disabled={page + 1 >= pages} onClick={() => setPage(page + 1)}>NEXT →</button>
          </div>
        </main>
      </div>
    </div>
  );
}
