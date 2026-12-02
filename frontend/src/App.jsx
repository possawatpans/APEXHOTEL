import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { supabase } from './supabaseClient';
import { useAuth, AuthForm } from './Auth';
import ChatWidget from './components/ChatWidget';
import './App.css';

const img = (id) => `https://images.unsplash.com/photo-${id}?auto=format&fit=crop&w=1200&q=80`;
const FALLBACK = [
  { id: 1, name: 'Presidential Ocean Suite', description: 'ห้องสวีทวิวทะเล panoramic 180 องศา อ่างอาบน้ำหินอ่อน และบัตเลอร์ส่วนตัว 24 ชั่วโมง', price_per_night: 18500, capacity: 2, image_url: img('1582719478250-c89cae4dc85b') },
  { id: 2, name: 'Grand Royal Villa', description: 'วิลล่าส่วนตัวพร้อมสระอินฟินิตี้ ตกแต่งด้วยเฟอร์นิเจอร์นำเข้าสไตล์คลาสสิกร่วมสมัย', price_per_night: 28000, capacity: 4, image_url: img('1618773928121-c32242e63f39') },
  { id: 3, name: 'Executive Deluxe Room', description: 'ความสงบเงียบสำหรับทั้งพักผ่อนและธุรกิจ ด้วยเตียง Premium King Size', price_per_night: 9500, capacity: 2, image_url: img('1590490360182-c33d57733427') },
];
const CARS = [
  { id: 'phantom', name: 'Rolls-Royce Phantom', tag: 'THE SIGNATURE', seats: 3, rate: 12000, note: 'ไอคอนแห่งความเงียบสงบ พร้อม Starlight Headliner' },
  { id: 'maybach', name: 'Mercedes-Maybach S680', tag: 'EXECUTIVE', seats: 3, rate: 8500, note: 'เบาะ Executive ปรับนอนได้ พร้อมแชมเปญเย็น' },
  { id: 'alphard', name: 'Toyota Alphard VIP', tag: 'FAMILY & AIRPORT', seats: 6, rate: 4500, note: 'ที่นั่งกัปตัน เหมาะกับครอบครัวและรับส่งสนามบิน' },
];
const XP = [['01', 'Michelin Dining', 'อาหารรังสรรค์โดยเชฟระดับมิชลินสตาร์ พร้อมไวน์คอลเลกชันหายาก'], ['02', 'Royal Wellness Spa', 'ทรีตเมนต์ระดับไฮเอนด์ และการบำบัดด้วยสมุนไพรโบราณ'], ['03', 'Private Yacht Charter', 'ล่องเรือยอชต์ชมพระอาทิตย์ตก พร้อมบัตเลอร์ตลอดทริป']];

const thb = (n) => '฿' + Number(n || 0).toLocaleString();
// แปลงแถวจาก room_types ให้เป็นรูปแบบที่หน้าเว็บใช้ — ถ้าชื่อคอลัมน์จริงต่างจากนี้ ให้เพิ่มชื่อต่อท้าย ?? ได้
const norm = (r, i) => ({
  id: r.room_type_id ?? r.id,
  name: r.name ?? r.type_name ?? r.room_type_name ?? r.room_type ?? `Suite ${i + 1}`,
  description: r.description ?? r.detail ?? '',
  price_per_night: Number(r.price_per_night ?? r.price ?? r.base_price ?? r.rate ?? 0),
  capacity: Number(r.max_capacity ?? r.capacity ?? r.max_guests ?? r.max_occupancy ?? 2),
  image_url: r.image_url ?? r.image ?? r.photo_url ?? FALLBACK[i % FALLBACK.length].image_url,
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

function BookingModal({ room, stay, user, onClose, onDone }) {
  const [f, setF] = useState({ name: user?.user_metadata?.full_name || '', phone: '', in: stay.in, out: stay.out });
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const n = nights(f.in, f.out), total = n * room.price_per_night;
  const submit = async (e) => {
    e.preventDefault(); setBusy(true); setErr('');
    const { data, error } = await supabase.rpc('book_room', { p_room_type_id: room.id, p_check_in: f.in, p_check_out: f.out, p_name: f.name, p_phone: f.phone });
    setBusy(false);
    if (error) return setErr(error.message);
    onDone(`Reservation #${data.booking_id} — ${room.name}, ห้อง ${data.room_number}, ${data.nights} คืน · ${thb(data.total)}`);
  };
  return (
    <Modal onClose={onClose}>
      <div className="m-img" style={{ backgroundImage: `url(${room.image_url})` }}><b>{room.name}</b></div>
      <form className="m-form" onSubmit={submit}>
        <span className="eyebrow">RESERVE YOUR SUITE</span>
        <Field label="GUEST NAME" required value={f.name} onChange={set('name')} />
        <Field label="PHONE" required value={f.phone} onChange={set('phone')} />
        <div className="two"><Field label="CHECK-IN" type="date" min={today} required value={f.in} onChange={set('in')} />
          <Field label="CHECK-OUT" type="date" min={f.in || today} required value={f.out} onChange={set('out')} /></div>
        <div className="sum"><span>{n ? `${n} คืน × ${thb(room.price_per_night)}` : 'เลือกวันที่เข้าพัก'}</span><b>{thb(total)}</b></div>
        {err && <p className="ad-err">{err}</p>}
        <button className="btn fill" disabled={!n || busy}>{busy ? '…' : 'CONFIRM RESERVATION'}</button>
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
    onDone(`Chauffeur #${data.booking_id} — ${car.name}, ${t.date} ${t.time} · ${thb(data.total)}`);
  };
  return (
    <section id="chauffeur" className="sec">
      <Head eyebrow="PRIVATE CHAUFFEUR" title="Arrive in" em="Absolute Silence" />
      <div className="split">
        <div className="cars rv">
          {CARS.map((c) => (
            <button key={c.id} className={`car ${car.id === c.id ? 'on' : ''}`} onClick={() => setCar(c)}>
              <small>{c.tag}</small><h3>{c.name}</h3><p>{c.note}</p>
              <span>{c.seats} SEATS · {thb(c.rate)} / HR</span>
            </button>
          ))}
        </div>
        <form className="panel rv" onSubmit={submit}>
          <Field label="PICK-UP" required placeholder="โรงแรม / สนามบิน" value={t.from} onChange={set('from')} />
          <Field label="DESTINATION" required value={t.to} onChange={set('to')} />
          <div className="two"><Field label="DATE" type="date" min={today} required value={t.date} onChange={set('date')} />
            <Field label="TIME" type="time" required value={t.time} onChange={set('time')} /></div>
          <Field label="HOURS (MIN. 2)" type="number" min="2" max="24" value={t.hours} onChange={set('hours')} />
          <div className="sum"><span>{car.name}</span><b>{thb(total)}</b></div>
          {err && <p className="ad-err">{err}</p>}
          <button className="btn fill" disabled={busy}>{busy ? '…' : session ? 'RESERVE CHAUFFEUR' : 'SIGN IN TO RESERVE'}</button>
        </form>
      </div>
    </section>
  );
}

function Dining({ session, onAuth, onDone }) {
  const [menu, setMenu] = useState(null);
  const [cat, setCat] = useState('');
  const [cart, setCart] = useState({});
  const [room, setRoom] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    supabase.from('menu_items').select('menu_id, item_name, price, is_available, categories(category_name)').order('menu_id')
      .then(({ data }) => {
        const g = {};
        (data || []).filter((m) => m.is_available !== false).forEach((m) => { const c = m.categories?.category_name || 'Menu'; (g[c] = g[c] || []).push(m); });
        setMenu(g); setCat(Object.keys(g)[0] || '');
      })
      .catch(() => setMenu({}));
  }, []);

  const all = Object.values(menu || {}).flat();
  const lines = all.filter((m) => cart[m.menu_id]);
  const total = lines.reduce((s, m) => s + m.price * cart[m.menu_id], 0);
  const add = (id, d) => setCart((c) => ({ ...c, [id]: Math.max(0, (c[id] || 0) + d) }));
  const order = async (e) => {
    e.preventDefault();
    if (!session) return onAuth();
    setBusy(true); setErr('');
    const { data, error } = await supabase.rpc('place_room_service', { p_room_number: room.trim(), p_items: lines.map((m) => ({ menu_id: m.menu_id, qty: cart[m.menu_id] })) });
    setBusy(false);
    if (error) return setErr(error.message);
    setCart({});
    onDone(`Room Service #${data.order_id} — ห้อง ${room} · ${thb(data.total)} · เสิร์ฟภายใน 25 นาที`);
    setRoom('');
  };
  return (
    <section id="dining" className="sec dark">
      <Head eyebrow="IN-ROOM DINING" title="The Menu," em="Served to Your Door" />
      <div className="split dine">
        <div className="rv">
          {menu === null && <p className="muted">Loading menu…</p>}
          {menu && !all.length && <p className="muted">ยังไม่มีเมนูในระบบ</p>}
          <div className="tabs">{Object.keys(menu || {}).map((k) => <button key={k} className={k === cat ? 'on' : ''} onClick={() => setCat(k)}>{k}</button>)}</div>
          {(menu?.[cat] || []).map((m) => (
            <div className="dish" key={m.menu_id}>
              <div><h4>{m.item_name}<s /><b>{thb(m.price)}</b></h4></div>
              <div className="qty"><button onClick={() => add(m.menu_id, -1)}>−</button><span>{cart[m.menu_id] || 0}</span><button onClick={() => add(m.menu_id, 1)}>+</button></div>
            </div>
          ))}
        </div>
        <form className="panel sticky rv" onSubmit={order}>
          <span className="eyebrow">YOUR ORDER</span>
          {lines.length === 0 && <p className="muted">ยังไม่มีรายการ — เลือกเมนูจากด้านซ้าย</p>}
          {lines.map((m) => <div className="line" key={m.menu_id}><span>{cart[m.menu_id]} × {m.item_name}</span><b>{thb(m.price * cart[m.menu_id])}</b></div>)}
          <Field label="ROOM NUMBER" required placeholder="เช่น 101" value={room} onChange={(e) => setRoom(e.target.value)} />
          <div className="sum"><span>Total</span><b>{thb(total)}</b></div>
          {err && <p className="ad-err">{err}</p>}
          <button className="btn fill" disabled={!total || busy}>{busy ? '…' : session ? 'PLACE ORDER' : 'SIGN IN TO ORDER'}</button>
        </form>
      </div>
    </section>
  );
}

export default function App() {
  const [rooms, setRooms] = useState([]);
  const [solid, setSolid] = useState(false);
  const [stay, setStay] = useState({ in: '', out: '', guests: 2 });
  const [booking, setBooking] = useState(null);
  const [toast, setToast] = useState('');
  const { session, isAdmin } = useAuth();
  const [authOpen, setAuthOpen] = useState(false);

  useEffect(() => {
    supabase.from('room_types').select('*')
      .then(({ data, error }) => setRooms(!error && data?.length ? data.map(norm) : FALLBACK))
      .catch(() => setRooms(FALLBACK));
    const onScroll = () => setSolid(window.scrollY > 60);
    window.addEventListener('scroll', onScroll);
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    const io = new IntersectionObserver((es) => es.forEach((e) => e.isIntersecting && e.target.classList.add('in')), { threshold: 0.12 });
    document.querySelectorAll('.rv:not(.in)').forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, [rooms.length]);

  const notify = (m) => { setBooking(null); setToast(m); setTimeout(() => setToast(''), 7000); };
  const shown = rooms.filter((r) => r.capacity >= stay.guests);

  return (
    <div className="app">
      <header className={`nav ${solid ? 'solid' : ''}`}>
        <a href="#top" className="brand"><b>APEX</b><small>HOTEL & RESORT</small></a>
        <nav><a href="#suites">Suites</a><a href="#chauffeur">Chauffeur</a><a href="#dining">Dining</a><a href="#experiences">Experiences</a></nav>
        <div className="nav-r">
          {isAdmin && <Link to="/admin" className="btn ghost">ADMIN</Link>}
          {session
            ? <><span className="me">{session.user.email}</span><button className="btn ghost" onClick={() => supabase.auth.signOut()}>SIGN OUT</button></>
            : <button className="btn ghost" onClick={() => setAuthOpen(true)}>SIGN IN</button>}
          <a href="#suites" className="btn fill">RESERVE</a>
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
          <Field label="CHECK-IN" type="date" min={today} value={stay.in} onChange={(e) => setStay({ ...stay, in: e.target.value })} />
          <Field label="CHECK-OUT" type="date" min={stay.in || today} value={stay.out} onChange={(e) => setStay({ ...stay, out: e.target.value })} />
          <label className="fld"><span>GUESTS</span>
            <select value={stay.guests} onChange={(e) => setStay({ ...stay, guests: +e.target.value })}>
              {[1, 2, 3, 4, 5, 6].map((n) => <option key={n} value={n}>{n} Guest{n > 1 && 's'}</option>)}
            </select></label>
          <a href="#suites" className="btn fill">CHECK AVAILABILITY</a>
        </div>
      </section>

      <div className="marquee"><div>{Array(4).fill('PRIVATE BUTLER 24/7 ✦ CHAUFFEUR ✦ IN-ROOM DINING ✦ ROYAL SPA ✦ YACHT CHARTER ✦ ').join('')}</div></div>

      <section id="suites" className="sec">
        <Head eyebrow="ACCOMMODATIONS" title="Suites &" em="Sanctuaries" />
        <div className="rooms">
          {shown.length === 0 && <p className="muted">ไม่มีห้องที่รองรับ {stay.guests} ท่าน — ลองลดจำนวนผู้เข้าพัก</p>}
          {shown.map((r) => (
            <article key={r.id} className="room rv" onClick={() => (session ? setBooking(r) : setAuthOpen(true))}>
              <div className="room-img" style={{ backgroundImage: `url(${r.image_url})` }} />
              <div className="room-txt">
                <small>UP TO {r.capacity} GUESTS</small>
                <h3>{r.name}</h3>
                <p>{r.description}</p>
                <div className="room-foot"><span>{thb(r.price_per_night)} <i>/ night</i></span><b>RESERVE →</b></div>
              </div>
            </article>
          ))}
        </div>
      </section>

      <Chauffeur session={session} onAuth={() => setAuthOpen(true)} onDone={notify} />
      <Dining session={session} onAuth={() => setAuthOpen(true)} onDone={notify} />

      <section id="experiences" className="sec">
        <Head eyebrow="THE APEX EXPERIENCE" title="Curated" em="Privileges" />
        <div className="xp">{XP.map(([n, t, d]) => <div key={n} className="rv"><span>{n}</span><h3>{t}</h3><p>{d}</p></div>)}</div>
      </section>

      <footer>
        <a href="#top" className="brand"><b>APEX</b><small>HOTEL & RESORT</small></a>
        <p>© 2026 APEX HOTEL & RESORT. ALL RIGHTS RESERVED.</p>
        <Link to="/admin" className="staff">STAFF LOGIN</Link>
      </footer>

      {booking && <BookingModal room={booking} stay={stay} user={session?.user} onClose={() => setBooking(null)} onDone={notify} />}
      {authOpen && !session && <Modal narrow onClose={() => setAuthOpen(false)}><AuthForm onDone={() => setAuthOpen(false)} /></Modal>}
      {toast && <div className="toast"><span>✦</span>{toast}</div>}
      <ChatWidget />
    </div>
  );
}
  