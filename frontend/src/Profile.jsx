import { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { supabase } from './supabaseClient';
import { useAuth, AuthForm } from './Auth';
import './App.css';
import './Profile.css';

const thb = (n) => '฿' + Number(n || 0).toLocaleString();
const dShort = (d) => (d ? new Date(`${String(d).slice(0, 10)}T00:00:00`).toLocaleDateString('th-TH', { day: 'numeric', month: 'short', year: 'numeric' }) : '-');
const dTime = (d) => (d ? new Date(d).toLocaleString('th-TH', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '-');
const STATUS = {
  confirmed: ['ยืนยันแล้ว', 'ok'], pending: ['รอดำเนินการ', 'wait'], checked_in: ['เช็คอินแล้ว', 'ok'],
  completed: ['เสร็จสิ้น', 'done'], checked_out: ['เช็คเอาท์แล้ว', 'done'], cancelled: ['ยกเลิกแล้ว', 'bad'], canceled: ['ยกเลิกแล้ว', 'bad'],
};
const Badge = ({ s }) => { const [t, c] = STATUS[String(s || '').toLowerCase()] || [s || '-', 'wait']; return <span className={`badge ${c}`}>{t}</span>; };

export default function Profile() {
  const { session, isAdmin } = useAuth();
  const [data, setData] = useState(null);
  const [loadErr, setLoadErr] = useState('');
  const [tab, setTab] = useState('rooms');
  const [ask, setAsk] = useState(null);   // `${kind}:${id}` ที่กำลังรอยืนยันการยกเลิก
  const [busy, setBusy] = useState('');
  const [msg, setMsg] = useState({ t: '', ok: true });

  const load = useCallback(async () => {
    const { data: d, error } = await supabase.rpc('get_my_bookings');
    if (error) { setLoadErr(error.message); setData({ profile: null, rooms: [], cars: [] }); return; }
    setLoadErr(''); setData(d);
  }, []);

  useEffect(() => { window.scrollTo(0, 0); }, []);
  useEffect(() => { if (session) load(); }, [session, load]);

  const cancel = async (kind, id) => {
    setBusy(`${kind}:${id}`); setMsg({ t: '', ok: true });
    const { error } = await supabase.rpc(kind === 'room' ? 'cancel_my_room_booking' : 'cancel_my_car_booking', { p_booking_id: id });
    setBusy(''); setAsk(null);
    if (error) return setMsg({ t: error.message, ok: false });
    setMsg({ t: `ยกเลิกการจอง #${id} เรียบร้อยแล้ว`, ok: true });
    load();
  };

  const Cancel = ({ kind, id }) => {
    const k = `${kind}:${id}`;
    if (ask === k) return (
      <div className="pf-confirm"><span>ยืนยันยกเลิก?</span>
        <button className="btn ghost" onClick={() => setAsk(null)} disabled={busy === k}>ไม่ยกเลิก</button>
        <button className="btn danger" onClick={() => cancel(kind, id)} disabled={busy === k}>{busy === k ? '…' : 'ยืนยันยกเลิก'}</button>
      </div>
    );
    return <button className="btn ghost" onClick={() => setAsk(k)}>ยกเลิกการจอง</button>;
  };

  const nav = (
    <header className="nav solid">
      <Link to="/" className="brand"><b>DEL LUNA</b><small>HOTEL</small></Link>
      <nav><a href="/#suites">จองห้อง</a><a href="/#chauffeur">จองรถทัวร์</a><Link to="/menu">สั่งอาหาร</Link></nav>
      <div className="nav-r">
        {isAdmin && <Link to="/admin" className="btn ghost">ผู้ดูแลระบบ</Link>}
        {session && <button className="btn ghost" onClick={() => supabase.auth.signOut()}>ออกจากระบบ</button>}
      </div>
    </header>
  );

  // ยังไม่ล็อกอิน → ต้องล็อกอินก่อนจึงจะเห็นโปรไฟล์
  if (session === undefined) return <div className="app profile-page">{nav}<main className="pf-main"><p className="muted">กำลังโหลด…</p></main></div>;
  if (!session) return (
    <div className="app profile-page">{nav}
      <main className="pf-main narrow">
        <div className="head"><span className="eyebrow">MY PROFILE</span><h2>เข้าสู่ระบบเพื่อดู <em>โปรไฟล์ของคุณ</em></h2><i className="rule" /></div>
        <div className="panel"><AuthForm onDone={() => {}} /></div>
      </main>
    </div>
  );

  const rooms = data?.rooms || [], cars = data?.cars || [];
  const p = data?.profile;
  const list = tab === 'rooms' ? rooms : cars;

  return (
    <div className="app profile-page">
      {nav}
      <main className="pf-main">
        <div className="head">
          <span className="eyebrow">MY PROFILE</span>
          <h2>โปรไฟล์ <em>ของฉัน</em></h2><i className="rule" />
        </div>

        <section className="pf-card">
          <div><small>ชื่อ</small><p>{p?.name || session.user.user_metadata?.full_name || '-'}</p></div>
          <div><small>อีเมล</small><p>{session.user.email}</p></div>
          <div><small>เบอร์โทร</small><p>{p?.phone || '-'}</p></div>
          <div><small>เป็นสมาชิกตั้งแต่</small><p>{dShort(p?.created_at || session.user.created_at)}</p></div>
        </section>

        <div className="tabs pf-tabs">
          <button className={tab === 'rooms' ? 'on' : ''} onClick={() => setTab('rooms')}>การจองห้องพัก ({rooms.length})</button>
          <button className={tab === 'cars' ? 'on' : ''} onClick={() => setTab('cars')}>การจองรถทัวร์ ({cars.length})</button>
        </div>

        {msg.t && <p className={msg.ok ? 'auth-ok' : 'ad-err'}>{msg.t}</p>}
        {loadErr && <p className="ad-err">โหลดข้อมูลไม่สำเร็จ: {loadErr}</p>}
        {data === null && <p className="muted">กำลังโหลดการจอง…</p>}
        {data && !list.length && !loadErr && (
          <p className="muted">ยังไม่มีการจอง{tab === 'rooms' ? 'ห้องพัก' : 'รถทัวร์'} — <Link to="/" className="pf-link">{tab === 'rooms' ? 'เลือกห้องพัก' : 'จองรถทัวร์'}</Link></p>
        )}

        <div className="pf-list">
          {tab === 'rooms' && rooms.map((b) => (
            <article key={b.booking_id} className={`pf-item ${b.can_cancel ? '' : 'past'}`}>
              <div className="pf-top"><h3>{b.room_type} <i>· ห้อง {b.room_number}</i></h3><Badge s={b.status} /></div>
              <div className="pf-grid">
                <div><small>รหัสการจอง</small><p>#{b.booking_id}</p></div>
                <div><small>เช็คอิน</small><p>{dShort(b.check_in)}</p></div>
                <div><small>เช็คเอาท์</small><p>{dShort(b.check_out)}</p></div>
                <div><small>จำนวนคืน</small><p>{b.nights} คืน</p></div>
                <div><small>ยอดรวม</small><p className="gold">{thb(b.total)}</p></div>
              </div>
              <div className="pf-foot"><span className="muted">จองเมื่อ {dTime(b.booking_date)}</span>{b.can_cancel && <Cancel kind="room" id={b.booking_id} />}</div>
            </article>
          ))}
          {tab === 'cars' && cars.map((b) => (
            <article key={b.booking_id} className={`pf-item ${b.can_cancel ? '' : 'past'}`}>
              <div className="pf-top"><h3>{b.car}</h3><Badge s={b.status} /></div>
              <div className="pf-grid">
                <div><small>รหัสการจอง</small><p>#{b.booking_id}</p></div>
                <div><small>เวลารับ</small><p>{dTime(b.pickup_at)}</p></div>
                <div><small>จุดรับ → จุดหมาย</small><p>{b.pickup} → {b.destination}</p></div>
                <div><small>ระยะเวลา</small><p>{b.hours} ชม.</p></div>
                <div><small>ยอดรวม</small><p className="gold">{thb(b.total)}</p></div>
              </div>
              <div className="pf-foot"><span />{b.can_cancel && <Cancel kind="car" id={b.booking_id} />}</div>
            </article>
          ))}
        </div>
      </main>
    </div>
  );
}
