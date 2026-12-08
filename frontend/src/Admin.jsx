import { useState, useEffect, useCallback, useRef } from 'react';
import { Link } from 'react-router-dom';
import { supabase } from './supabaseClient';
import { AdminGate } from './Auth';
import OrdersTab from './OrdersTab';
import Dashboard from './Dashboard';
import { LABELS, kindOf, coerce, asText, inferCols, inputType, useSchema } from './dbtools';
import './Admin.css';
import './Panel.css';

const BACKEND_URL = import.meta.env.VITE_BACKEND_URL || 'https://apexhotel-lemon.vercel.app';
const thb = (n) => '฿' + Number(n || 0).toLocaleString();
const lab = (n) => (LABELS[n] ? `${n} (${LABELS[n]})` : n);
const short = (t) => t.replace('timestamp with time zone', 'timestamptz').replace('character varying', 'varchar');
const fmt = (v) => v == null ? <i className="nul">—</i>
  : typeof v === 'boolean' ? (v ? '✓' : '✗')
  : typeof v === 'string' && /^\d{4}-\d\d-\d\dT/.test(v) ? new Date(v).toLocaleString('th-TH', { dateStyle: 'medium', timeStyle: 'short' })
  : typeof v === 'object' ? JSON.stringify(v) : String(v);

export default function Admin() {
  return <AdminGate>{(session) => <Panel session={session} />}</AdminGate>;
}

function Grid({ cols, rows, actions, empty }) {
  return (
    <div className="pn-wrap"><table>
      <thead><tr>{cols.map((c) => <th key={c}>{c}</th>)}{actions && <th>จัดการ</th>}</tr></thead>
      <tbody>
        {rows.map((r, i) => <tr key={i}>{cols.map((c) => <td key={c}>{fmt(r[c])}</td>)}{actions && <td className="pn-act">{actions(r)}</td>}</tr>)}
        {!rows.length && <tr><td className="pn-empty" colSpan={cols.length + 1}>{empty}</td></tr>}
      </tbody>
    </table></div>
  );
}

export function Panel({ session }) {
  const [tab, setTab] = useState('dashboard');
  const { schema, auto } = useSchema();
  const [pend, setPend] = useState(0); // จำนวนออเดอร์อาหารที่รอรับ แสดงบนแท็บ
  useEffect(() => {
    const f = () => supabase.from('room_service_orders').select('*', { count: 'exact', head: true }).eq('status', 'pending').then(({ count }) => setPend(count ?? 0));
    f(); const t = setInterval(f, 15000);
    return () => clearInterval(t);
  }, []);
  const T = (k, text) => <button className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{text}</button>;
  return (
    <div className="pn">
      <header className="pn-nav">
        <div className="brand"><b>DEL LUNA</b><small>CONCIERGE CONSOLE</small></div>
        <nav className="pn-tabs">{T('dashboard', 'แดชบอร์ด')}{T('orders', `ออเดอร์อาหาร${pend ? ` (${pend})` : ''}`)}{T('data', 'จัดการข้อมูล (ทุกตาราง)')}{T('reports', 'รายงานสรุป (Views)')}{T('ai', 'AI ผู้ช่วยข้อมูล')}</nav>
        <div className="pn-user">
          <span className="muted pn-mail">{session.user.email}</span>
          <Link to="/editor" className="btn ghost">SPREADSHEET</Link>
          <Link to="/" className="btn ghost">VIEW SITE</Link>
          <button className="btn ghost" onClick={() => supabase.auth.signOut()}>ออกจากระบบ</button>
        </div>
      </header>
      <section className="pn-hero">
        <span className="eyebrow">DEL LUNA HOTEL</span>
        <h1>Hotel & Tour <em>Management</em></h1>
        <p>ระบบบริหารจัดการห้องพักและการท่องเที่ยวระดับองค์กร</p>
      </section>
      <div className="pn-body">
        {!auto && <p className="te-note">ยังไม่ได้รัน <b>supabase_editor.sql</b> — ใช้รายชื่อตารางที่กำหนดไว้ก่อน และเดาชนิดคอลัมน์จากแถวแรก</p>}
        {tab === 'dashboard' && <Dashboard />}
        {tab === 'orders' && <OrdersTab />}
        {tab === 'data' && <DataTab schema={schema} />}
        {tab === 'reports' && <ReportsTab schema={schema} />}
        {tab === 'ai' && <AiTab />}
      </div>
    </div>
  );
}

function FieldInput({ c, value, onChange, required }) {
  const k = kindOf(c.type);
  return (
    <label className="fld">
      <span>{c.name.toUpperCase()}{required && ' *'} <i className="pn-type">{short(c.type)}</i></span>
      {k === 'bool'
        ? <select value={value} onChange={(e) => onChange(e.target.value)}><option value="">—</option><option value="true">true</option><option value="false">false</option></select>
        : <input type={inputType(k)} step="any" required={required} value={value} onChange={(e) => onChange(e.target.value)} />}
    </label>
  );
}

export function DataTab({ schema }) {
  const tables = (schema || []).filter((t) => t.kind === 'table');
  const [tab, setTab] = useState('');
  const [meta, setMeta] = useState([]);
  const [rows, setRows] = useState([]);
  const [count, setCount] = useState(0);
  const [limit, setLimit] = useState(20);
  const [form, setForm] = useState(null); // { mode: 'add' | 'edit', row, v }
  const [err, setErr] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const flash = (m) => { setMsg(m); setTimeout(() => setMsg(''), 2500); };

  useEffect(() => { if (!tab && tables.length) setTab(tables.find((t) => t.name === 'rooms')?.name || tables[0].name); }, [schema]); // eslint-disable-line
  useEffect(() => { setLimit(20); setForm(null); setErr(''); }, [tab]);

  const load = useCallback(async () => {
    if (!tab || !schema) return;
    setBusy(true); setErr('');
    let cols = schema.find((t) => t.name === tab)?.columns;
    if (!cols) {
      const p = await supabase.from(tab).select('*').limit(1);
      if (p.error) { setErr(p.error.message); setRows([]); setMeta([]); setBusy(false); return; }
      cols = p.data[0] ? inferCols(p.data[0]) : [];
    }
    setMeta(cols);
    const ord = cols.find((c) => c.pk)?.name || cols[0]?.name;
    let qy = supabase.from(tab).select('*', { count: 'exact' });
    if (ord) qy = qy.order(ord, { ascending: false });
    const { data, error, count: c } = await qy.range(0, limit - 1);
    if (error) setErr(error.message); else { setRows(data); setCount(c ?? data.length); }
    setBusy(false);
  }, [tab, limit, schema]);
  useEffect(() => { load(); }, [load]);

  const isPw = (n) => /password/i.test(n);
  const cols = meta.filter((c) => !isPw(c.name));
  const pk = meta.filter((c) => c.pk).map((c) => c.name);
  const canWrite = pk.length > 0;
  const fields = meta.filter((c) => !c.generated && (form?.mode === 'add' || (!isPw(c.name) && !c.pk)));
  const byKey = (q, r) => pk.reduce((acc, c) => acc.eq(c, r[c]), q);

  const openAdd = () => setForm({ mode: 'add', v: Object.fromEntries(meta.filter((c) => !c.generated).map((c) => [c.name, isPw(c.name) ? 'managed-by-supabase-auth' : ''])) });
  const openEdit = (r) => { setForm({ mode: 'edit', row: r, v: Object.fromEntries(meta.map((c) => [c.name, asText(kindOf(c.type), r[c.name])])) }); window.scrollTo({ top: 0, behavior: 'smooth' }); };

  const save = async (e) => {
    e.preventDefault(); setErr(''); setBusy(true);
    try {
      const out = {};
      for (const c of fields) {
        const k = kindOf(c.type), v = form.v[c.name];
        if (form.mode === 'add' ? v === '' : v === asText(k, form.row[c.name])) continue;
        out[c.name] = k === 'bool' ? (v === '' ? null : v === 'true') : coerce(k, v);
      }
      if (form.mode === 'edit' && !Object.keys(out).length) { setForm(null); return; }
      const r = form.mode === 'add' ? await supabase.from(tab).insert(out).select() : await byKey(supabase.from(tab).update(out), form.row).select();
      if (r.error) throw r.error;
      if (!r.data?.length) throw new Error('ไม่มีแถวถูกบันทึก (ตรวจสิทธิ์ RLS)');
      setForm(null); flash(form.mode === 'add' ? 'เพิ่มข้อมูลเรียบร้อย' : 'บันทึกการแก้ไขแล้ว'); load();
    } catch (x) { setErr(x.message); } finally { setBusy(false); }
  };
  const del = async (r) => {
    if (!window.confirm(`ลบแถว ${pk.map((c) => `${c}=${r[c]}`).join(', ')} ออกจาก ${tab} ?`)) return;
    const { data, error } = await byKey(supabase.from(tab).delete(), r).select();
    if (error) setErr(error.message); else if (!data?.length) setErr('ลบไม่สำเร็จ (ไม่พบแถว หรือไม่มีสิทธิ์)'); else { flash('ลบข้อมูลแล้ว'); load(); }
  };

  return (
    <>
      <section className="pn-card">
        <div className="pn-card-h">
          <div><h2>จัดการข้อมูล <em>(CRUD ทุกตาราง)</em></h2><p>เลือกตารางเพื่อจัดการข้อมูล ระบบสร้างฟอร์มให้อัตโนมัติจากโครงสร้างตาราง</p></div>
          <label className="pn-pick"><span>ตารางข้อมูล</span>
            <select value={tab} onChange={(e) => setTab(e.target.value)}>{tables.map((t) => <option key={t.name} value={t.name}>{lab(t.name)}</option>)}</select>
          </label>
        </div>
        <div className="pn-actions">
          <button className="btn fill" onClick={openAdd} disabled={!canWrite}>+ เพิ่มข้อมูลใหม่</button>
          <button className="btn ghost" onClick={() => setForm(null)} disabled={!form}>✕ ยกเลิกการแก้ไข</button>
          {msg && <span className="te-ok">✓ {msg}</span>}
        </div>
        {form && (
          <form className="pn-formwrap" onSubmit={save}>
            <h3 className="pn-sub">{form.mode === 'add' ? `เพิ่มข้อมูลใหม่ → ${tab}` : `แก้ไขข้อมูล → ${pk.map((c) => `${c}=${form.row[c]}`).join(', ')}`}</h3>
            <p className="muted pn-hint">{form.mode === 'add' ? 'เว้นว่างไว้เพื่อใช้ค่าเริ่มต้น / NULL · * = จำเป็นต้องกรอก' : 'แก้เฉพาะช่องที่ต้องการ ช่องที่ไม่เปลี่ยนจะไม่ถูกส่ง'}</p>
            <div className="pn-form">
              {fields.map((c) => <FieldInput key={c.name} c={c} value={form.v[c.name] ?? ''} required={form.mode === 'add' && !c.nullable && !c.has_default} onChange={(v) => setForm({ ...form, v: { ...form.v, [c.name]: v } })} />)}
            </div>
            <button className="btn fill" disabled={busy}>{busy ? '…' : form.mode === 'add' ? 'บันทึกข้อมูล' : 'บันทึกการแก้ไข'}</button>
          </form>
        )}
        {err && <p className="ad-err pn-err">⚠ {err}</p>}
      </section>

      <section className="pn-card">
        <div className="pn-card-h">
          <div><h2>ข้อมูลในตาราง: <em>{tab}</em></h2><p>(แสดง {rows.length} จาก {count} แถวล่าสุด){!canWrite && meta.length > 0 && ' · ตารางนี้ไม่มีคีย์หลัก (อ่านอย่างเดียว)'}</p></div>
          <button className="btn ghost" onClick={load}>{busy ? '…' : '↻ รีเฟรชข้อมูล'}</button>
        </div>
        <Grid cols={cols.map((c) => c.name)} rows={rows} empty={busy ? 'กำลังโหลด…' : `ไม่พบข้อมูลในตาราง ${tab}`}
          actions={canWrite && ((r) => <><button onClick={() => openEdit(r)}>แก้ไข</button><button className="pn-del" onClick={() => del(r)}>ลบ</button></>)} />
        {rows.length < count && <div className="pn-more"><button className="btn ghost" onClick={() => setLimit(limit + 20)}>โหลดเพิ่ม (+20)</button></div>}
      </section>
    </>
  );
}

export function ReportsTab({ schema }) {
  const views = (schema || []).filter((t) => t.kind === 'view');
  const [v, setV] = useState('');
  const [rows, setRows] = useState([]);
  const [err, setErr] = useState('');
  const [kpi, setKpi] = useState(null);

  useEffect(() => { if (!v && views.length) setV(views[0].name); }, [schema]); // eslint-disable-line
  useEffect(() => {
    (async () => {
      const [rm, pay, cu, bk] = await Promise.all([
        supabase.from('rooms').select('status'),
        supabase.from('payments').select('amount,status'),
        supabase.from('customers').select('*', { count: 'exact', head: true }),
        supabase.from('room_bookings').select('*', { count: 'exact', head: true }),
      ]);
      const s = { total: 0, available: 0, occupied: 0, maintenance: 0 };
      (rm.data || []).forEach((r) => { s.total++; if (s[r.status] !== undefined) s[r.status]++; });
      setKpi({ ...s, revenue: (pay.data || []).filter((p) => p.status === 'paid').reduce((a, p) => a + Number(p.amount || 0), 0), customers: cu.count ?? 0, bookings: bk.count ?? 0 });
    })();
  }, []);
  useEffect(() => {
    if (!v) return;
    setErr('');
    const first = views.find((x) => x.name === v)?.columns?.[0]?.name; // เรียงแถวใหม่สุดขึ้นก่อน
    let qy = supabase.from(v).select('*');
    if (first) qy = qy.order(first, { ascending: false });
    qy.limit(300).then(({ data, error }) => { if (error) { setErr(error.message); setRows([]); } else setRows(data); });
  }, [v]); // eslint-disable-line

  const cards = kpi ? [['ห้องทั้งหมด', kpi.total], ['ห้องว่าง', kpi.available], ['มีผู้เข้าพัก', kpi.occupied], ['ปิดซ่อมบำรุง', kpi.maintenance], ['รายได้ที่ชำระแล้ว', thb(kpi.revenue)], ['ลูกค้า · การจองห้อง', `${kpi.customers} · ${kpi.bookings}`]] : [];
  return (
    <>
      <section className="pn-card">
        <div className="pn-card-h"><div><h2>ภาพรวม <em>(Overview)</em></h2><p>ตัวเลขสำคัญของโรงแรมแบบเรียลไทม์</p></div></div>
        <div className="pn-kpi">{cards.map(([l, n]) => <div key={l}><small>{l}</small><b>{n}</b></div>)}{!kpi && <p className="muted">กำลังโหลด…</p>}</div>
      </section>
      <section className="pn-card">
        <div className="pn-card-h"><div><h2>รายงานสรุป <em>({views.length} Views)</em></h2><p>มุมมองข้อมูลสำเร็จรูปจากฐานข้อมูล (อ่านอย่างเดียว)</p></div></div>
        <div className="pn-pills">{views.map((x) => <button key={x.name} className={x.name === v ? 'on' : ''} onClick={() => setV(x.name)}>{LABELS[x.name] || x.name}</button>)}</div>
        {err && <p className="ad-err pn-err">⚠ {err}</p>}
        <Grid cols={Object.keys(rows[0] || {}).filter((c) => !/password/i.test(c))} rows={rows} empty="ไม่มีข้อมูลใน view นี้" />
      </section>
    </>
  );
}

const EXAMPLES = ['รายได้ที่ชำระแล้วทั้งหมดเท่าไหร่', 'ห้องประเภทไหนถูกจองบ่อยที่สุด', 'ลูกค้า 5 คนที่ใช้จ่ายสูงสุด'];

export function AiTab() {
  const [msgs, setMsgs] = useState([{ role: 'ai', text: 'สวัสดีครับ ถามข้อมูลโรงแรมได้เลย ผมจะสร้างคำสั่ง SQL แบบอ่านอย่างเดียวเพื่อค้นข้อมูลให้ และบันทึกลง chat_logs' }]);
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState(false);
  const end = useRef(null);
  useEffect(() => { end.current?.scrollIntoView({ behavior: 'smooth' }); }, [msgs]);

  const ask = async (text) => {
    text = text.trim(); if (!text || busy) return;
    setQ(''); setMsgs((m) => [...m, { role: 'user', text }]); setBusy(true);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const res = await fetch(`${BACKEND_URL}/api/admin/ask`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.access_token}` }, body: JSON.stringify({ question: text }) });
      const j = await res.json();
      if (!res.ok) throw new Error(j.error || 'เกิดข้อผิดพลาด');
      setMsgs((m) => [...m, { role: 'ai', text: j.answer, sql: j.sql, rows: j.rows }]);
    } catch (x) { setMsgs((m) => [...m, { role: 'ai', text: `⚠ ${x.message}` }]); } finally { setBusy(false); }
  };

  return (
    <section className="pn-card">
      <div className="pn-card-h"><div><h2>AI <em>ผู้ช่วยข้อมูล</em></h2><p>ถามเป็นภาษาไทยหรืออังกฤษ ระบบค้นข้อมูลแบบอ่านอย่างเดียวและสรุปให้</p></div></div>
      <div className="pn-chat">
        {msgs.map((m, i) => (
          <div key={i} className={`pn-msg ${m.role}`}>
            <p>{m.text}</p>
            {m.sql && <details><summary>SQL ที่ใช้</summary><pre>{m.sql}</pre></details>}
            {m.rows?.length > 0 && <Grid cols={Object.keys(m.rows[0])} rows={m.rows.slice(0, 10)} />}
          </div>
        ))}
        {busy && <div className="pn-msg ai muted">กำลังวิเคราะห์ข้อมูล…</div>}
        <div ref={end} />
      </div>
      <div className="pn-chips">{EXAMPLES.map((x) => <button key={x} onClick={() => ask(x)}>{x}</button>)}</div>
      <form className="pn-ask" onSubmit={(e) => { e.preventDefault(); ask(q); }}>
        <input placeholder="พิมพ์คำถามเกี่ยวกับข้อมูลโรงแรม…" value={q} onChange={(e) => setQ(e.target.value)} disabled={busy} />
        <button className="btn fill" disabled={busy}>ถาม AI</button>
      </form>
    </section>
  );
}
