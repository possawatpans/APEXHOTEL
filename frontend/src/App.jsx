import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { supabase } from './supabaseClient';
import { useAuth, AuthForm } from './Auth';
import ChatWidget from './components/ChatWidget';
import './App.css';

const img = (id) => `https://images.unsplash.com/photo-${id}?auto=format&fit=crop&w=1200&q=80`;
// room_types ในฐานข้อมูลไม่มีคอลัมน์รูปภาพ จึงหมุนใช้รูปชุดนี้แทน — ชื่อ/ราคา/รายละเอียดห้องมาจาก Supabase เท่านั้น
const IMAGES = [img('1582719478250-c89cae4dc85b'), img('1618773928121-c32242e63f39'), img('1590490360182-c33d57733427')];
const CARS = [
  { id: 's-class', name: 'Mercedes-Benz S-Class', tag: 'EXECUTIVE', seats: 3, rate: 1500, note: 'ซีดานหรูระดับผู้นำ นุ่มนวลเงียบสงบตลอดการเดินทาง' },
  { id: 'bmw-7', name: 'BMW 7 Series', tag: 'BUSINESS CLASS', seats: 3, rate: 1300, note: 'ห้องโดยสารกว้างขวาง พร้อมระบบความบันเทิงส่วนตัว' },
  { id: 'alphard', name: 'Alphard Executive Lounge', tag: 'FAMILY & AIRPORT', seats: 6, rate: 1500, note: 'เบาะกัปตันระดับเฟิร์สคลาส เหมาะกับครอบครัวและรับส่งสนามบิน' },
  { id: 'taycan', name: 'Porsche Taycan', tag: 'SPORT LUXURY', seats: 3, rate: 1700, note: 'สปอร์ตซาลูนพลังงานไฟฟ้า สมรรถนะสูงและเงียบสนิท' },
];
const XP = [['01', 'Michelin Dining', 'อาหารรังสรรค์โดยเชฟระดับมิชลินสตาร์ พร้อมไวน์คอลเลกชันหายาก'], ['02', 'Royal Wellness Spa', 'ทรีตเมนต์ระดับไฮเอนด์ และการบำบัดด้วยสมุนไพรโบราณ'], ['03', 'Private Yacht Charter', 'ล่องเรือยอชต์ชมพระอาทิตย์ตก พร้อมบัตเลอร์ตลอดทริป']];

const BACKEND_URL = import.meta.env.VITE_BACKEND_URL || 'https://apexhotel-lemon.vercel.app';
const thb = (n) => '฿' + Number(n || 0).toLocaleString();
// แปลงแถวจาก room_types ให้เป็นรูปแบบที่หน้าเว็บใช้ — ถ้าชื่อคอลัมน์จริงต่างจากนี้ ให้เพิ่มชื่อต่อท้าย ?? ได้
const norm = (r, i) => ({
  id: r.room_type_id ?? r.id,
  name: r.name ?? r.type_name ?? r.room_type_name ?? r.room_type ?? `Suite ${i + 1}`,
  description: r.description ?? r.detail ?? '',
  price_per_night: Number(r.price_per_night ?? r.price ?? r.base_price ?? r.rate ?? 0),
  capacity: Number(r.max_capacity ?? r.capacity ?? r.max_guests ?? r.max_occupancy ?? 2),
  image_url: r.image_url ?? r.image ?? r.photo_url ?? IMAGES[i % IMAGES.length],
});
const today = new Date().toISOString().slice(0, 10);
const nights = (a, b) => (a && b ? Math.max(0, Math.round((new Date(b) - new Date(a)) / 864e5)) : 0);


const Field = ({ label, ...p }) => <label className="fld"><span>{label}</span><input {...p} /></label>;
const Head = ({ eyebrow, title, em }) => (
  <div className="head rv"><span className="eyebrow">{eyebrow}</span><h2>{title} <em>{em}</em></h2><i className="rule" /></div>
);
const Modal = ({ onClose, narrow, children }) => (
  <div className="modal-bg" onClick={onClose}><div className={`modal ${narrow ? 'narrow' : ''}`} onClick={(e) => e.stopPropagation()}><button className="x" onClick={onClose}>×</button>{children}</div></div>
);

function BookingModal({ room, stay, user, token, onClose, onDone }) {
  const [f, setF] = useState({ name: user?.user_metadata?.full_name || '', phone: '', in: stay.in, out: stay.out });
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const n = nights(f.in, f.out), total = n * room.price_per_night;
  const [left, setLeft] = useState(null); // จำนวนห้องว่างของประเภทนี้ในช่วงวันที่เลือก (null = ยังไม่ทราบ)
  useEffect(() => {
    if (!(n > 0)) { setLeft(null); return; }
    let live = true;
    setLeft(null);
    supabase.rpc('get_room_availability', { p_check_in: f.in, p_check_out: f.out })
      .then(({ data }) => { if (live) setLeft((data || []).find((r) => r.room_type_id === room.id)?.available ?? 0); });
    return () => { live = false; };
  }, [f.in, f.out, n, room.id]);
  const submit = async (e) => {
    e.preventDefault(); setBusy(true); setErr('');
    const { data, error } = await supabase.rpc('reserve_room', { p_room_type_id: room.id, p_check_in: f.in, p_check_out: f.out, p_name: f.name, p_phone: f.phone });
    if (error) { setBusy(false); return setErr(error.message); }
    // จองสำเร็จและบันทึกลง Supabase แล้ว → ขอให้ backend ส่งอีเมลยืนยัน (ถ้าส่งไม่สำเร็จ การจองยังคงอยู่)
    let mail = ` · ส่งอีเมลยืนยันไปที่ ${user?.email}`;
    try {
      const r = await fetch(`${BACKEND_URL}/api/send-booking-confirmation`, {
        method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          booking_id: data.booking_id,
          guest_name: f.name,
          room_name: room.name,
          room_number: data.room_number,
          check_in: f.in,
          check_out: f.out,
          nights: data.nights,
          total: data.total,
        }),
      });
      if (!r.ok) mail = ' · (ส่งอีเมลยืนยันไม่สำเร็จ แต่การจองถูกบันทึกแล้ว)';
    } catch { mail = ' · (ส่งอีเมลยืนยันไม่สำเร็จ แต่การจองถูกบันทึกแล้ว)'; }
    setBusy(false);
    onDone(`จองห้องสำเร็จ #${data.booking_id} — ${room.name}, ห้อง ${data.room_number}, ${data.nights} คืน · ${thb(data.total)}${mail}`);
  };
  return (
    <Modal onClose={onClose}>
      <div className="m-img" style={{ backgroundImage: `url(${room.image_url})` }}><b>{room.name}</b></div>
      <form className="m-form" onSubmit={submit}>
        <span className="eyebrow">จองห้องพัก</span>
        <Field label="ชื่อผู้เข้าพัก" required value={f.name} onChange={set('name')} />
        <Field label="เบอร์โทรศัพท์" required value={f.phone} onChange={set('phone')} />
        <div className="two"><Field label="เช็คอิน" type="date" min={today} required value={f.in} onChange={set('in')} />
          <Field label="เช็คเอาท์" type="date" min={f.in || today} required value={f.out} onChange={set('out')} /></div>
        <div className="sum"><span>{n ? `${n} คืน × ${thb(room.price_per_night)}` : 'เลือกวันที่เข้าพัก'}</span><b>{thb(total)}</b></div>
        {n > 0 && <p className={left === 0 ? 'ad-err' : 'auth-ok'}>{left === null ? 'กำลังตรวจสอบห้องว่าง…' : left === 0 ? 'ห้องประเภทนี้เต็มในช่วงวันที่เลือก' : `ห้องว่าง ${left} ห้อง`}</p>}
        {err && <p className="ad-err">{err}</p>}
        <button className="btn fill" disabled={!n || busy || !left}>{busy ? '…' : 'ยืนยันการจองห้อง'}</button>
      </form>
    </Modal>
  );
}

function Chauffeur({ session, onAuth, onDone }) {
  const [car, setCar] = useState(CARS[0]);
  const [t, setT] = useState({ from: '', to: '', date: '', time: '', hours: 4 });
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setT({ ...t, [k]: e.target.value });
  const total = car.rate * t.hours;
  const submit = async (e) => {
    e.preventDefault();
    if (!session) return onAuth();
    setBusy(true); setErr('');
    const { data, error } = await supabase.rpc('book_car', { p_car: car.name, p_pickup: t.from, p_destination: t.to, p_pickup_at: new Date(`${t.date}T${t.time}`).toISOString(), p_hours: +t.hours });
    setBusy(false);
    if (error) return setErr(error.message);
    onDone(`จองรถทัวร์สำเร็จ #${data.booking_id} — ${car.name}, ${t.date} ${t.time} · ${thb(data.total)}`);
  };
  return (
    <section id="chauffeur" className="sec">
      <Head eyebrow="02 · จองรถทัวร์" title="Arrive in" em="Absolute Silence" />
      <div className="split">
        <div className="cars rv">
          {CARS.map((c) => (
            <button key={c.id} className={`car ${car.id === c.id ? 'on' : ''}`} onClick={() => setCar(c)}>
              <small>{c.tag}</small><h3>{c.name}</h3><p>{c.note}</p>
              <span>{c.seats} ที่นั่ง · {thb(c.rate)} / ชม.</span>
            </button>
          ))}
        </div>
        <form className="panel rv" onSubmit={submit}>
          <Field label="จุดรับ" required placeholder="โรงแรม / สนามบิน" value={t.from} onChange={set('from')} />
          <Field label="จุดหมาย" required value={t.to} onChange={set('to')} />
          <div className="two"><Field label="วันที่" type="date" min={today} required value={t.date} onChange={set('date')} />
            <Field label="เวลา" type="time" required value={t.time} onChange={set('time')} /></div>
          <Field label="จำนวนชั่วโมง (ขั้นต่ำ 2)" type="number" min="2" max="24" value={t.hours} onChange={set('hours')} />
          <div className="sum"><span>{car.name}</span><b>{thb(total)}</b></div>
          {err && <p className="ad-err">{err}</p>}
          <button className="btn fill" disabled={busy}>{busy ? '…' : session ? 'จองรถทัวร์' : 'เข้าสู่ระบบเพื่อจองรถ'}</button>
        </form>
      </div>
    </section>
  );
}

function DiningTeaser() {
  return (
    <section id="dining" className="sec dark">
      <Head eyebrow="03 · สั่งอาหารถึงห้อง" title="The Menu," em="Served to Your Door" />
      <div className="menu-teaser rv">
        <p>รูมเซอร์วิสตลอด 24 ชั่วโมง — อาหารเช้า จานหลัก ซุป สลัด เครื่องดื่ม ของหวาน และเมนูสำหรับเด็ก</p>
        <Link to="/menu" className="btn fill">ดูเมนูทั้งหมดและสั่งอาหาร →</Link>
      </div>
    </section>
  );
}

export default function App() {
  const [rooms, setRooms] = useState([]);
  const [roomsErr, setRoomsErr] = useState('');
  const [solid, setSolid] = useState(false);
  const [stay, setStay] = useState({ in: '', out: '', guests: 2 });
  const [booking, setBooking] = useState(null);
  const [toast, setToast] = useState('');
  const { session, isAdmin } = useAuth();
  const [authOpen, setAuthOpen] = useState(false);
  const [avail, setAvail] = useState(null); // { room_type_id: จำนวนห้องว่าง } เมื่อเลือกวันที่แล้ว
  const [tick, setTick] = useState(0);

  useEffect(() => {
    supabase.from('room_types').select('*')
      .then(({ data, error }) => { if (error) setRoomsErr(error.message); setRooms((data || []).map(norm)); })
      .catch((e) => setRoomsErr(e.message));
    const onScroll = () => setSolid(window.scrollY > 60);
    window.addEventListener('scroll', onScroll);
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    if (!(nights(stay.in, stay.out) > 0)) { setAvail(null); return; }
    let live = true;
    supabase.rpc('get_room_availability', { p_check_in: stay.in, p_check_out: stay.out })
      .then(({ data }) => { if (live && data) setAvail(Object.fromEntries(data.map((r) => [r.room_type_id, r.available]))); });
    return () => { live = false; };
  }, [stay.in, stay.out, tick]);

  useEffect(() => {
    const io = new IntersectionObserver((es) => es.forEach((e) => e.isIntersecting && e.target.classList.add('in')), { threshold: 0.12 });
    document.querySelectorAll('.rv:not(.in)').forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, [rooms.length]);

  const notify = (m) => { setBooking(null); setTick((t) => t + 1); setToast(m); setTimeout(() => setToast(''), 7000); };
  const shown = rooms.filter((r) => r.capacity >= stay.guests);
  const left = (r) => (avail ? avail[r.id] ?? 0 : null);

  return (
    <div className="app">
      <header className={`nav ${solid ? 'solid' : ''}`}>
        <a href="#top" className="brand"><b>DEL LUNA</b><small>HOTEL</small></a>
        <nav><a href="#suites">จองห้อง</a><a href="#chauffeur">จองรถทัวร์</a><Link to="/menu">สั่งอาหาร</Link></nav>
        <div className="nav-r">
          {isAdmin && <Link to="/admin" className="btn ghost">ผู้ดูแลระบบ</Link>}
          {session
            ? <><Link to="/profile" className="me" title="โปรไฟล์และการจองของฉัน">{session.user.email}</Link><button className="btn ghost" onClick={() => supabase.auth.signOut()}>ออกจากระบบ</button></>
            : <button className="btn ghost" onClick={() => setAuthOpen(true)}>เข้าสู่ระบบ</button>}
        </div>
      </header>

      <section id="top" className="hero">
        <div className="hero-bg" />
        <div className="hero-in">
          <span className="eyebrow">EST. 2026 · BANGKOK</span>
          <h1>Beyond<br /><em>Ordinary</em></h1>
          <p>ที่ซึ่งทุกรายละเอียดถูกรังสรรค์เพื่อคุณเพียงหนึ่งเดียว</p>
        </div>
        <div className="bar">
          <Field label="เช็คอิน" type="date" min={today} value={stay.in} onChange={(e) => setStay({ ...stay, in: e.target.value })} />
          <Field label="เช็คเอาท์" type="date" min={stay.in || today} value={stay.out} onChange={(e) => setStay({ ...stay, out: e.target.value })} />
          <label className="fld"><span>จำนวนผู้เข้าพัก</span>
            <select value={stay.guests} onChange={(e) => setStay({ ...stay, guests: +e.target.value })}>
              {[1, 2, 3, 4, 5, 6].map((n) => <option key={n} value={n}>{n} ท่าน</option>)}
            </select></label>
          <a href="#suites" className="btn fill">ตรวจสอบห้องว่าง</a>
        </div>
      </section>

      <section className="quick">
        <a href="#suites" className="qa rv"><span>01</span><h3>จองห้องพัก</h3><p>เลือกห้อง เลือกวันเข้าพัก ยืนยันได้ทันที</p><i>→</i></a>
        <a href="#chauffeur" className="qa rv"><span>02</span><h3>จองรถทัวร์</h3><p>รถหรูพร้อมคนขับส่วนตัว รับ-ส่งทั่วกรุงเทพฯ</p><i>→</i></a>
        <Link to="/menu" className="qa rv"><span>03</span><h3>สั่งอาหาร</h3><p>รูมเซอร์วิส เสิร์ฟถึงห้องพักของคุณ</p><i>→</i></Link>
      </section>

      <div className="marquee"><div>{Array(4).fill('PRIVATE BUTLER 24/7 ✦ CHAUFFEUR ✦ IN-ROOM DINING ✦ ROYAL SPA ✦ YACHT CHARTER ✦ ').join('')}</div></div>

      <section id="suites" className="sec">
        <Head eyebrow="01 · จองห้องพัก" title="Suites &" em="Sanctuaries" />
        <div className="rooms">
          {roomsErr && <p className="ad-err">โหลดข้อมูลห้องพักไม่สำเร็จ: {roomsErr}</p>}
          {rooms.length > 0 && shown.length === 0 && <p className="muted">ไม่มีห้องที่รองรับ {stay.guests} ท่าน — ลองลดจำนวนผู้เข้าพัก</p>}
          {shown.map((r) => (
            <article key={r.id} className={`room rv ${left(r) === 0 ? 'full' : ''}`} onClick={() => { if (left(r) === 0) return; session ? setBooking(r) : setAuthOpen(true); }}>
              <div className="room-img" style={{ backgroundImage: `url(${r.image_url})` }} />
              <div className="room-txt">
                <small>พักได้สูงสุด {r.capacity} ท่าน{left(r) !== null && (left(r) === 0 ? ' · เต็ม' : ` · ว่าง ${left(r)} ห้อง`)}</small>
                <h3>{r.name}</h3>
                <p>{r.description}</p>
                <div className="room-foot"><span>{thb(r.price_per_night)} <i>/ คืน</i></span><b>{left(r) === 0 ? 'ห้องเต็ม' : 'จองห้องนี้ →'}</b></div>
              </div>
            </article>
          ))}
        </div>
      </section>

      <Chauffeur session={session} onAuth={() => setAuthOpen(true)} onDone={notify} />
      <DiningTeaser />

      <section id="experiences" className="sec">
        <Head eyebrow="THE DEL LUNA EXPERIENCE" title="Curated" em="Privileges" />
        <div className="xp">{XP.map(([n, t, d]) => <div key={n} className="rv"><span>{n}</span><h3>{t}</h3><p>{d}</p></div>)}</div>
      </section>

      <footer>
        <a href="#top" className="brand"><b>DEL LUNA</b><small>HOTEL</small></a>
        <p>© 2026 DEL LUNA HOTEL. ALL RIGHTS RESERVED.</p>
        <Link to="/admin" className="staff">สำหรับเจ้าหน้าที่</Link>
      </footer>

      {booking && <BookingModal room={booking} stay={stay} user={session?.user} token={session?.access_token} onClose={() => setBooking(null)} onDone={notify} />}
      {authOpen && !session && <Modal narrow onClose={() => setAuthOpen(false)}><AuthForm onDone={() => setAuthOpen(false)} /></Modal>}
      {toast && <div className="toast"><span>✦</span>{toast}</div>}
      <ChatWidget />
    </div>
  );
}
