import { useState, useEffect, useCallback, useRef } from 'react';
import { Link } from 'react-router-dom';
import { supabase } from './supabaseClient';
import { useAuth, AuthForm, Avatar } from './Auth';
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
  const fileRef = useRef(null);
  const [upBusy, setUpBusy] = useState(false);

  // ย่อรูปเป็น 256×256 (ครอปกลาง) แล้วอัปโหลดเข้า Storage bucket 'avatars' → เก็บ URL ไว้ใน user_metadata
  const onPick = async (e) => {
    const file = e.target.files?.[0]; e.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) return setMsg({ t: 'กรุณาเลือกไฟล์รูปภาพ', ok: false });
    setUpBusy(true); setMsg({ t: '', ok: true });
    try {
      const bmp = await createImageBitmap(file);
      const S = 256, m = Math.min(bmp.width, bmp.height);
      const cv = document.createElement('canvas'); cv.width = cv.height = S;
      cv.getContext('2d').drawImage(bmp, (bmp.width - m) / 2, (bmp.height - m) / 2, m, m, 0, 0, S, S);
      const blob = await new Promise((r) => cv.toBlob(r, 'image/jpeg', 0.85));
      const path = `${session.user.id}/avatar.jpg`;
      const up = await supabase.storage.from('avatars').upload(path, blob, { upsert: true, contentType: 'image/jpeg' });
      if (up.error) throw up.error;
      const { data: pub } = supabase.storage.from('avatars').getPublicUrl(path);
      const { error } = await supabase.auth.updateUser({ data: { avatar_url: `${pub.publicUrl}?v=${Date.now()}` } });
      if (error) throw error;
      setMsg({ t: 'เปลี่ยนรูปโปรไฟล์เรียบร้อยแล้ว', ok: true });
    } catch (err) { setMsg({ t: `อัปโหลดรูปไม่สำเร็จ: ${err.message}`, ok: false }); }
    setUpBusy(false);
  };

  const load = useCallback(async () => {
    const [main, carRes, tourRes] = await Promise.all([supabase.rpc('get_my_bookings'), supabase.rpc('get_my_car_bookings'), supabase.rpc('get_my_tour_bookings')]);
    // แยก error ของห้อง/รถ เพื่อไม่ให้ฝั่งหนึ่งพังแล้วอีกฝั่งหายไปด้วย
    const errs = [];
    if (main.error) errs.push(`ห้องพัก: ${main.error.message}`);
    if (carRes.error) errs.push(`รถ: ${carRes.error.message}`);
    if (tourRes.error) errs.push(`ทัวร์: ${tourRes.error.message}`);
    setLoadErr(errs.join(' | '));
    setData({
      profile: main.data?.profile || null,
      rooms: main.data?.rooms || [],
      cars: carRes.data || [],
      tours: tourRes.data || [],
    });
  }, []);

  useEffect(() => { window.scrollTo(0, 0); }, []);
  useEffect(() => { if (session) load(); }, [session, load]);

  const cancel = async (kind, id) => {
    setBusy(`${kind}:${id}`); setMsg({ t: '', ok: true });
    const { error } = await supabase.rpc({ room: 'cancel_my_room_booking', car: 'cancel_my_car_booking', tour: 'cancel_my_tour_booking' }[kind], { p_booking_id: id });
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
      <nav><a href="/#suites">จองห้อง</a><a href="/#chauffeur">จองรถ</a><a href="/#tours">จองทัวร์</a><Link to="/menu">สั่งอาหาร</Link></nav>
      <div className="nav-r">
        {isAdmin && <Link to="/admin" className="btn ghost">ผู้ดูแลระบบ</Link>}
        {session && <><Avatar user={session.user} to="/profile" /><button className="btn ghost" onClick={() => supabase.auth.signOut()}>ออกจากระบบ</button></>}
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

  const rooms = data?.rooms || [], cars = data?.cars || [], tours = data?.tours || [];
  const p = data?.profile;
  const list = tab === 'rooms' ? rooms : tab === 'cars' ? cars : tours;

  return (
    <div className="app profile-page">
      {nav}
      <main className="pf-main">
        <div className="head">
          <span className="eyebrow">MY PROFILE</span>
          <h2>โปรไฟล์ <em>ของฉัน</em></h2><i className="rule" />
        </div>

        <section className="pf-card">
          <div className="pf-avatar">
            <Avatar user={session.user} size={96} />
            <input ref={fileRef} type="file" accept="image/*" hidden onChange={onPick} />
            <button type="button" className="btn ghost" disabled={upBusy} onClick={() => fileRef.current?.click()}>{upBusy ? 'กำลังอัปโหลด…' : 'เปลี่ยนรูปโปรไฟล์'}</button>
          </div>
          <div><small>ชื่อ</small><p>{p?.name || session.user.user_metadata?.full_name || '-'}</p></div>
          <div><small>อีเมล</small><p>{session.user.email}</p></div>
          <div><small>เบอร์โทร</small><p>{p?.phone || '-'}</p></div>
          <div><small>เป็นสมาชิกตั้งแต่</small><p>{dShort(p?.created_at || session.user.created_at)}</p></div>
        </section>

        <div className="tabs pf-tabs">
          <button className={tab === 'rooms' ? 'on' : ''} onClick={() => setTab('rooms')}>การจองห้องพัก ({rooms.length})</button>
          <button className={tab === 'cars' ? 'on' : ''} onClick={() => setTab('cars')}>การจองรถ ({cars.length})</button>
          <button className={tab === 'tours' ? 'on' : ''} onClick={() => setTab('tours')}>การจองทัวร์ ({tours.length})</button>
        </div>

        {msg.t && <p className={msg.ok ? 'auth-ok' : 'ad-err'}>{msg.t}</p>}
        {loadErr && <p className="ad-err">โหลดข้อมูลไม่สำเร็จ: {loadErr}</p>}
        {data === null && <p className="muted">กำลังโหลดการจอง…</p>}
        {data && !list.length && !loadErr && (
          <p className="muted">ยังไม่มีการจอง{tab === 'rooms' ? 'ห้องพัก' : tab === 'cars' ? 'รถ' : 'ทัวร์'} — <a href={tab === 'rooms' ? '/#suites' : tab === 'cars' ? '/#chauffeur' : '/#tours'} className="pf-link">{tab === 'rooms' ? 'เลือกห้องพัก' : tab === 'cars' ? 'จองรถ' : 'เลือกแพ็กเกจทัวร์'}</a></p>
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
              <div className="pf-top"><h3>{b.car_name} <i>· {b.category}</i></h3><Badge s={b.status} /></div>
              <div className="pf-grid">
                <div><small>รหัสการจอง</small><p>#{b.booking_id}</p></div>
                <div><small>จำนวนวัน</small><p>{b.days} วัน</p></div>
                <div><small>จองเมื่อ</small><p>{dTime(b.created_at)}</p></div>
                <div><small>ยอดรวม</small><p className="gold">{thb(b.total)}</p></div>
              </div>
              <div className="pf-foot"><span />{b.can_cancel && <Cancel kind="car" id={b.booking_id} />}</div>
            </article>
          ))}
          {tab === 'tours' && tours.map((b) => (
            <article key={b.booking_id} className={`pf-item ${b.can_cancel ? '' : 'past'}`}>
              <div className="pf-top"><h3>{b.package_name} <i>· {b.destination}</i></h3><Badge s={b.status} /></div>
              <div className="pf-grid">
                <div><small>รหัสการจอง</small><p>#{b.booking_id}</p></div>
                <div><small>วันที่เดินทาง</small><p>{dShort(b.tour_date)}</p></div>
                <div><small>ระยะเวลา</small><p>{b.duration_hours} ชม.</p></div>
                <div><small>ไกด์</small><p>{b.guide_name || '-'}</p></div>
                <div><small>ยอดรวม</small><p className="gold">{thb(b.total)}</p></div>
              </div>
              <div className="pf-foot"><span />{b.can_cancel && <Cancel kind="tour" id={b.booking_id} />}</div>
            </article>
          ))}
        </div>
      </main>
    </div>
  );
}
    