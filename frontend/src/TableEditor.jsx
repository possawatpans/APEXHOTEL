import { useState, useEffect, useCallback, useRef } from 'react';
import { Link } from 'react-router-dom';
import { supabase } from './supabaseClient';
import { AdminGate } from './Auth';
import './TableEditor.css';

const PAGE = 50;
// ใช้เมื่อยังไม่ได้รัน supabase_editor.sql (ระบบจะเดาคอลัมน์จากข้อมูลแถวแรกแทน)
const KNOWN = ['car_bookings', 'categories', 'chat_logs', 'customers', 'menu_items', 'order_details', 'payments', 'promotions', 'reviews', 'room_bookings', 'room_service_orders', 'room_types', 'rooms', 'staff', 'tour_bookings', 'tour_guides', 'tour_packages'];
const KNOWN_VIEWS = ['view_all_reviews', 'view_available_rooms', 'view_room_bookings', 'view_tour_bookings'];

const kindOf = (t) => /^(smallint|integer|bigint|numeric|decimal|real|double)/.test(t) ? 'number' : /^boolean/.test(t) ? 'bool' : t === 'date' ? 'date' : /^timestamp/.test(t) ? 'datetime' : /^jsonb?$/.test(t) ? 'json' : 'text';
const pad = (n) => String(n).padStart(2, '0');
const toLocal = (v) => { const d = new Date(v); return isNaN(d) ? '' : `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`; };
const coerce = (k, v) => { if (v === '' || v == null) return null; if (k === 'number') return Number(v); if (k === 'datetime') return new Date(v).toISOString(); if (k === 'json') return JSON.parse(v); return v; };
const asText = (k, v) => (v == null ? '' : k === 'datetime' ? toLocal(v) : typeof v === 'object' ? JSON.stringify(v) : String(v));
const inferCols = (row) => Object.entries(row).map(([name, v], i) => ({
  name, nullable: true, has_default: true, generated: false, pk: i === 0,
  type: typeof v === 'number' ? 'numeric' : typeof v === 'boolean' ? 'boolean' : typeof v === 'string' && /^\d{4}-\d\d-\d\dT/.test(v) ? 'timestamp with time zone' : typeof v === 'string' && /^\d{4}-\d\d-\d\d$/.test(v) ? 'date' : v && typeof v === 'object' ? 'jsonb' : 'text',
}));
const inputType = (k) => ({ number: 'number', date: 'date', datetime: 'datetime-local' }[k] || 'text');

export default function TableEditor() {
  return <AdminGate><Editor /></AdminGate>;
}

function Cell({ col, value, canEdit, onSave }) {
  const k = kindOf(col.type);
  const [on, setOn] = useState(false);
  const [d, setD] = useState('');
  const done = useRef(false);
  const show = value == null ? <i className="nul">NULL</i>
    : k === 'bool' ? (value ? '✓' : '✗')
    : k === 'datetime' ? new Date(value).toLocaleString('th-TH', { dateStyle: 'medium', timeStyle: 'short' })
    : typeof value === 'object' ? JSON.stringify(value) : String(value);

  if (k === 'bool') return <span className={canEdit ? 'tg' : ''} onClick={() => canEdit && onSave(!value)}>{show}</span>;
  if (!on) return <span className={canEdit ? 'ed' : ''} onClick={() => { if (!canEdit) return; done.current = false; setD(asText(k, value)); setOn(true); }}>{show}</span>;

  const finish = (save) => {
    if (done.current) return;
    done.current = true; setOn(false);
    if (!save || d === asText(k, value)) return;
    try { onSave(coerce(k, d)); } catch { window.alert('รูปแบบข้อมูลไม่ถูกต้อง'); }
  };
  return <input className="cell-in" autoFocus type={inputType(k)} step="any" value={d} onChange={(e) => setD(e.target.value)} onBlur={() => finish(true)}
    onKeyDown={(e) => { if (e.key === 'Enter') finish(true); if (e.key === 'Escape') finish(false); }} />;
}

function AddRow({ table, cols, onClose, onDone }) {
  const fields = cols.filter((c) => !c.generated);
  const [f, setF] = useState(() => Object.fromEntries(fields.map((c) => [c.name, /password/i.test(c.name) ? 'managed-by-supabase-auth' : ''])));
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (e) => {
    e.preventDefault(); setErr(''); setBusy(true);
    try {
      const row = {};
      for (const c of fields) {
        const v = f[c.name]; if (v === '') continue;
        const k = kindOf(c.type); row[c.name] = k === 'bool' ? v === 'true' : coerce(k, v);
      }
      const { data, error } = await supabase.from(table).insert(row).select();
      if (error) throw error;
      if (!data?.length) throw new Error('ไม่มีแถวถูกเพิ่ม (ตรวจสิทธิ์ RLS)');
      onDone();
    } catch (x) { setErr(x.message); } finally { setBusy(false); }
  };
  return (
    <div className="modal-bg" onClick={onClose}>
      <form className="modal wide te-form" onClick={(e) => e.stopPropagation()} onSubmit={submit}>
        <button type="button" className="x" onClick={onClose}>×</button>
        <span className="eyebrow">ADD ROW → {table}</span>
        <p className="muted te-hint">เว้นว่างไว้เพื่อใช้ค่าเริ่มต้น / NULL · * = จำเป็นต้องกรอก</p>
        {fields.map((c) => {
          const k = kindOf(c.type), req = !c.nullable && !c.has_default;
          return (
            <label className="fld" key={c.name}>
              <span>{c.name.toUpperCase()}{req && ' *'} <em className="te-type">{c.type}</em></span>
              {k === 'bool'
                ? <select value={f[c.name]} onChange={(e) => setF({ ...f, [c.name]: e.target.value })}><option value="">—</option><option value="true">true</option><option value="false">false</option></select>
                : <input type={inputType(k)} step="any" required={req} value={f[c.name]} onChange={(e) => setF({ ...f, [c.name]: e.target.value })} />}
            </label>
          );
        })}
        {err && <p className="ad-err">{err}</p>}
        <button className="btn fill" disabled={busy}>{busy ? '…' : 'INSERT ROW'}</button>
      </form>
    </div>
  );
}

function Editor() {
  const [schema, setSchema] = useState(null);
  const [auto, setAuto] = useState(true);
  const [tab, setTab] = useState('');
  const [meta, setMeta] = useState([]);
  const [rows, setRows] = useState([]);
  const [count, setCount] = useState(0);
  const [page, setPage] = useState(0);
  const [sort, setSort] = useState(null);
  const [q, setQ] = useState('');
  const [find, setFind] = useState('');
  const [err, setErr] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const [adding, setAdding] = useState(false);

  const flash = (m) => { setMsg(m); setTimeout(() => setMsg(''), 2500); };

  useEffect(() => {
    supabase.rpc('admin_schema').then(({ data, error }) => {
      if (error || !Array.isArray(data)) {
        setAuto(false);
        setSchema([...KNOWN.map((name) => ({ name, kind: 'table' })), ...KNOWN_VIEWS.map((name) => ({ name, kind: 'view' }))]);
        setTab('room_bookings');
      } else { setSchema(data); setTab(data.find((t) => t.kind === 'table')?.name || data[0]?.name || ''); }
    });
  }, []);
  useEffect(() => { setPage(0); setSort(null); setQ(''); }, [tab]);

  const load = useCallback(async () => {
    if (!tab || !schema) return;
    setBusy(true); setErr('');
    let cols = schema.find((t) => t.name === tab)?.columns;
    if (!cols) {
      const p = await supabase.from(tab).select('*').limit(1);
      if (p.error) { setErr(p.error.message); setRows([]); setCount(0); setMeta([]); setBusy(false); return; }
      cols = p.data[0] ? inferCols(p.data[0]) : [];
    }
    setMeta(cols);
    const orderCol = sort?.col || cols.find((c) => c.pk)?.name || cols[0]?.name;
    let qy = supabase.from(tab).select('*', { count: 'exact' });
    if (orderCol) qy = qy.order(orderCol, { ascending: sort ? sort.asc : false });
    const { data, error, count: c } = await qy.range(page * PAGE, page * PAGE + PAGE - 1);
    if (error) setErr(error.message); else { setRows(data); setCount(c ?? data.length); }
    setBusy(false);
  }, [tab, page, sort, schema]);
  useEffect(() => { load(); }, [load]);

  const cols = meta.filter((c) => !/password/i.test(c.name));
  const pk = meta.filter((c) => c.pk).map((c) => c.name);
  const isView = schema?.find((t) => t.name === tab)?.kind === 'view';
  const canWrite = !isView && pk.length > 0;
  const match = (qy, r) => pk.reduce((acc, c) => acc.eq(c, r[c]), qy);

  const patchRow = async (r, col, val) => {
    const { data, error } = await match(supabase.from(tab).update({ [col]: val }), r).select();
    if (error) setErr(error.message);
    else if (!data?.length) setErr('แก้ไขไม่สำเร็จ (ไม่พบแถว หรือไม่มีสิทธิ์)');
    else { flash('Saved'); load(); }
  };
  const delRow = async (r) => {
    if (!window.confirm(`ลบแถว ${pk.map((c) => `${c}=${r[c]}`).join(', ')} ออกจาก ${tab} ?`)) return;
    const { data, error } = await match(supabase.from(tab).delete(), r).select();
    if (error) setErr(error.message);
    else if (!data?.length) setErr('ลบไม่สำเร็จ (ไม่พบแถว หรือไม่มีสิทธิ์)');
    else { flash('Deleted'); load(); }
  };

  const shown = rows.filter((r) => JSON.stringify(r).toLowerCase().includes(q.toLowerCase()));
  const exportCsv = () => {
    const esc = (v) => `"${(v == null ? '' : typeof v === 'object' ? JSON.stringify(v) : String(v)).replace(/"/g, '""')}"`;
    const csv = [cols.map((c) => c.name).join(','), ...shown.map((r) => cols.map((c) => esc(r[c.name])).join(','))].join('\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob(['\ufeff' + csv], { type: 'text/csv' })); a.download = `${tab}.csv`; a.click();
  };
  const pages = Math.max(1, Math.ceil(count / PAGE));

  return (
    <div className="ad">
      <header className="ad-top">
        <div className="brand"><b>APEX</b><small>TABLE DATA EDITOR</small></div>
        <div className="ad-user">
          <Link to="/admin" className="btn ghost">DASHBOARD</Link><Link to="/" className="btn ghost">VIEW SITE</Link>
          <button className="btn ghost" onClick={() => supabase.auth.signOut()}>SIGN OUT</button>
        </div>
      </header>
      <h1 className="te-title">TABLE DATA <em>Editor</em></h1>
      {!auto && <p className="te-note">ยังไม่ได้รัน <b>supabase_editor.sql</b> — ตอนนี้ใช้รายชื่อตารางที่กำหนดไว้ และเดาชนิดคอลัมน์จากแถวแรก (ถ้าตารางว่างจะเพิ่มแถวไม่ได้) รันไฟล์นั้นเพื่อให้ระบบรู้ทุกตารางและชนิดข้อมูลอัตโนมัติ</p>}

      <div className="ad-grid">
        <aside className="ad-side">
          <input className="te-find" placeholder="Search tables…" value={find} onChange={(e) => setFind(e.target.value)} />
          {['table', 'view'].map((kind) => {
            const list = (schema || []).filter((t) => t.kind === kind && t.name.includes(find.toLowerCase()));
            return list.length ? (
              <div key={kind}><small>{kind === 'table' ? 'TABLES' : 'VIEWS'} · {list.length}</small>
                {list.map((t) => <button key={t.name} className={t.name === tab ? 'on' : ''} onClick={() => setTab(t.name)}>{t.name}</button>)}
              </div>
            ) : null;
          })}
        </aside>

        <main>
          <div className="ad-bar">
            <h3>{tab} <i>{count} rows{isView && ' · read-only view'}{!isView && !pk.length && meta.length > 0 && ' · no primary key (read-only)'}</i></h3>
            <div className="ad-tools">
              <input placeholder="ค้นหาในหน้านี้…" value={q} onChange={(e) => setQ(e.target.value)} />
              {canWrite && <button className="btn fill" onClick={() => setAdding(true)}>+ ADD ROW</button>}
              <button className="btn ghost" onClick={load}>{busy ? '…' : 'REFRESH'}</button>
              <button className="btn ghost" onClick={exportCsv} disabled={!rows.length}>EXPORT CSV</button>
            </div>
          </div>
          {err && <p className="ad-err">⚠ {err}</p>}
          {msg && <p className="te-ok">✓ {msg}</p>}
          {canWrite && <p className="muted te-hint">คลิกที่ช่องเพื่อแก้ไข · Enter = บันทึก · Esc = ยกเลิก · ✕ = ลบแถว · คลิกหัวคอลัมน์เพื่อเรียงข้อมูล</p>}

          <div className="ad-wrap">
            <table>
              <thead><tr>
                {cols.map((c) => (
                  <th key={c.name} className="sort" onClick={() => setSort((s) => (s?.col === c.name ? { col: c.name, asc: !s.asc } : { col: c.name, asc: true }))}>
                    {c.pk && <span className="te-key">◆</span>}{c.name}{sort?.col === c.name && (sort.asc ? ' ↑' : ' ↓')}<span className="te-type">{c.type.replace('timestamp with time zone', 'timestamptz').replace('character varying', 'varchar')}</span>
                  </th>
                ))}
                {canWrite && <th />}
              </tr></thead>
              <tbody>
                {shown.map((r, i) => (
                  <tr key={pk.map((c) => r[c]).join('|') || i}>
                    {cols.map((c) => <td key={c.name}><Cell col={c} value={r[c.name]} canEdit={canWrite && !c.pk && !c.generated} onSave={(v) => patchRow(r, c.name, v)} /></td>)}
                    {canWrite && <td><button className="ad-del" onClick={() => delRow(r)}>✕</button></td>}
                  </tr>
                ))}
                {!shown.length && <tr><td className="muted ad-empty" colSpan={cols.length + 1}>{busy ? 'Loading…' : 'ไม่มีข้อมูล (หรือ RLS ไม่อนุญาตให้อ่าน)'}</td></tr>}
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
      {adding && <AddRow table={tab} cols={meta} onClose={() => setAdding(false)} onDone={() => { setAdding(false); flash('Row added'); load(); }} />}
    </div>
  );
}
