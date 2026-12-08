import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { supabase } from './supabaseClient';
import { useAuth, AuthForm, Avatar } from './Auth';
import ChatWidget from './components/ChatWidget';
import { CarMedia } from './media';
import { useAccess } from './access';
import './App.css';

const img = (id) => `https://images.unsplash.com/photo-${id}?auto=format&fit=crop&w=1200&q=80`;
// room_types ในฐานข้อมูลไม่มีคอลัมน์รูปภาพ จึงหมุนใช้รูปชุดนี้แทน — ชื่อ/ราคา/รายละเอียดห้องมาจาก Supabase เท่านั้น
const IMAGES = [img('1582719478250-c89cae4dc85b'), img('1618773928121-c32242e63f39'), img('1590490360182-c33d57733427')];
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

function BookingModal({ room, stay, user, token, onClose, onDone, onPaid }) {
  const [f, setF] = useState({ name: user?.user_metadata?.full_name || '', phone: '', in: stay.in, out: stay.out });
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(null); // หลังจองสำเร็จ → ขั้นชำระเงินมัดจำ
  const [method, setMethod] = useState('credit_card');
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
    setDone({ id: data.booking_id, msg: `จองห้องสำเร็จ #${data.booking_id} — ${room.name}, ห้อง ${data.room_number}, ${data.nights} คืน · ${thb(data.total)}${mail}`, total: data.total });
  };
  // ชำระเงินมัดจำ → ปลดล็อกบริการอื่น
  const pay = async () => {
    setBusy(true); setErr('');
    const { data, error } = await supabase.rpc('pay_my_bill', { p_items: [{ type: 'room', id: done.id }], p_method: method });
    setBusy(false);
    if (error) return setErr(error.message);
    await onPaid?.();
    onDone(`ชำระเงินสำเร็จ ${thb(data?.total ?? done.total)} — ปลดล็อกบริการรถ ทัวร์ และสั่งอาหารแล้ว`);
  };
  // ปิดโดยยังไม่จ่าย: การจองยังอยู่ ไปชำระต่อได้ที่โปรไฟล์ > ค่าใช้จ่าย
  const later = () => onDone(`${done.msg} · ยังไม่ได้ชำระเงิน — ชำระได้ที่โปรไฟล์ > ค่าใช้จ่าย เพื่อปลดล็อกบริการอื่น`);
  if (done) return (
    <Modal onClose={later}>
      <div className="m-img" style={{ backgroundImage: `url(${room.image_url})` }}><b>{room.name}</b></div>
      <div className="m-form">
        <span className="eyebrow">ชำระเงินมัดจำ</span>
        <p className="auth-ok">{done.msg}</p>
        <p className="muted">ชำระเงินเพื่อยืนยันการจอง แล้วระบบจะเปิดบริการจองรถ จองทัวร์ และสั่งอาหารให้</p>
        <label className="fld"><span>วิธีชำระ</span>
          <select value={method} onChange={(e) => setMethod(e.target.value)}>
            <option value="credit_card">บัตรเครดิต</option>
            <option value="bank_transfer">โอนเงิน</option>
          </select></label>
        <div className="sum"><span>ยอดที่ต้องชำระ</span><b>{thb(done.total)}</b></div>
        {err && <p className="ad-err">{err}</p>}
        <button className="btn fill" disabled={busy} onClick={pay}>{busy ? '…' : 'ชำระเงิน'}</button>
        <button type="button" className="btn ghost" disabled={busy} onClick={later}>ไว้ทีหลัง</button>
      </div>
    </Modal>
  );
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
  const [cars, setCars] = useState([]);
  const [carsErr, setCarsErr] = useState('');
  const [car, setCar] = useState(null);
  const [days, setDays] = useState(1);
  const [start, setStart] = useState(() => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; });
  const [busyIds, setBusyIds] = useState(() => new Set());
  const [pickup, setPickup] = useState('');
  const [notes, setNotes] = useState('');
  const [cat, setCat] = useState('all');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const n = Math.max(1, Math.floor(+days || 0));

  // โหลดรถทุกคัน + รายการรถที่ไม่ว่างในช่วงวันที่เลือก (รถที่ไม่ว่างยังแสดงอยู่ แต่เลือกไม่ได้)
  const loadCars = async () => {
    const [all, busy] = await Promise.all([
      supabase.from('cars').select('*').in('status', ['available', 'booked']).order('car_id'),
      supabase.rpc('get_busy_car_ids', { p_start: start, p_days: n }),
    ]);
    const e = all.error || busy.error;
    if (e) { setCarsErr(e.message); return; }
    const ids = new Set((busy.data || []).map(Number));
    setCarsErr(''); setBusyIds(ids); setCars(all.data || []);
    const free = (all.data || []).filter((c) => !ids.has(Number(c.car_id)));
    setCar((cur) => free.find((c) => c.car_id === cur?.car_id) || free[0] || null);
  };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { loadCars(); }, [start, n]);

  const total = car ? Number(car.price_per_day) * n : 0;
  const cats = [...new Set(cars.map((c) => c.category).filter(Boolean))];
  const list = cat === 'all' ? cars : cars.filter((c) => c.category === cat);
  const step = (d) => setDays(Math.min(30, Math.max(1, n + d)));
  const submit = async (e) => {
    e.preventDefault();
    if (!session) return onAuth();
    if (!car) return;
    setBusy(true); setErr('');
    const { data, error } = await supabase.rpc('book_car', { p_car_id: car.car_id, p_days: n, p_start_date: start, p_pickup: pickup, p_notes: notes });
    setBusy(false);
    if (error) return setErr(error.message);
    onDone(`จองรถสำเร็จ #${data.booking_id} — ${car.car_name}, รับรถ ${start}, ${n} วัน · ${thb(data.total ?? total)}`);
    loadCars();
  };
  return (
    <section id="chauffeur" className="sec">
      <Head eyebrow="จองรถ" title="Arrive in" em="Absolute Silence" />
      {cats.length > 1 && (
        <div className="fleet-tabs rv">
          <button type="button" className={cat === 'all' ? 'on' : ''} onClick={() => setCat('all')}>ทั้งหมด</button>
          {cats.map((k) => <button type="button" key={k} className={cat === k ? 'on' : ''} onClick={() => setCat(k)}>{k}</button>)}
        </div>
      )}
      <div className="fleet-wrap">
        <div className="fleet rv">
          {carsErr && <p className="ad-err">โหลดข้อมูลรถไม่สำเร็จ: {carsErr}</p>}
          {!carsErr && cars.length === 0 && <p className="muted">ยังไม่มีรถในระบบ</p>}
          {list.map((c) => (
            <button type="button" key={c.car_id} className={`veh ${car?.car_id === c.car_id ? 'on' : ''}`} disabled={busyIds.has(Number(c.car_id))} style={busyIds.has(Number(c.car_id)) ? { opacity: 0.4, cursor: 'not-allowed' } : undefined} onClick={() => setCar(c)}>
              <CarMedia car={c} className="veh-pic" />
              {c.category && <span className="veh-cat">{c.category}</span>}
              <em className="veh-tick">✓</em>
              <div className="veh-tx">
                <h3>{c.car_name}</h3>
                <p>{c.capacity} ที่นั่ง{busyIds.has(Number(c.car_id)) ? ' · ไม่ว่างในช่วงวันที่เลือก' : ''}</p>
                <b>{thb(c.price_per_day)}<i>/ วัน</i></b>
              </div>
            </button>
          ))}
        </div>

        <form className="res rv" onSubmit={submit}>
          {car ? (
            <>
              <div className="res-hero">
                <CarMedia car={car} className="res-pic" />
                <div className="res-cap"><small>{car.category}</small><h3>{car.car_name}</h3></div>
              </div>
              <dl className="res-spec">
                <div><dt>จำนวนที่นั่ง</dt><dd>{car.capacity}</dd></div>
                <div><dt>ราคาต่อวัน</dt><dd>{thb(car.price_per_day)}</dd></div>
              </dl>
            </>
          ) : <p className="muted res-body">เลือกรถที่ต้องการจากรายการ</p>}
          <div className="res-body">
            <label className="fld"><span>วันที่รับรถ</span><input type="date" required value={start} min={new Date().toISOString().slice(0, 10)} onChange={(e) => setStart(e.target.value)} /></label>
            <div className="stepper">
              <span>จำนวนวันที่เช่า</span>
              <div>
                <button type="button" onClick={() => step(-1)} aria-label="ลดจำนวนวัน">−</button>
                <input type="number" min="1" max="30" required value={days} onChange={(e) => setDays(e.target.value)} />
                <button type="button" onClick={() => step(1)} aria-label="เพิ่มจำนวนวัน">+</button>
              </div>
            </div>
            <label className="fld"><span>จุดรับรถ</span><input placeholder="เช่น ล็อบบี้โรงแรม, สนามบิน" value={pickup} onChange={(e) => setPickup(e.target.value)} /></label>
            <label className="fld"><span>หมายเหตุ (ถ้ามี)</span><input placeholder="เช่น ขอเบาะเด็ก" value={notes} onChange={(e) => setNotes(e.target.value)} /></label>
            <div className="sum"><span>{car ? `${car.car_name} × ${n} วัน` : 'เลือกรถ'}</span><b>{thb(total)}</b></div>
            {err && <p className="ad-err">{err}</p>}
            <button className="btn fill" disabled={busy || !car}>{busy ? '…' : session ? 'จองรถ' : 'เข้าสู่ระบบเพื่อจองรถ'}</button>
            <p className="res-note">ราคาคำนวณจากจำนวนวันที่เช่า</p>
          </div>
        </form>
      </div>
    </section>
  );
}

function Tours({ session, onAuth, onDone }) {
  const [pkgs, setPkgs] = useState([]);
  const [pkgsErr, setPkgsErr] = useState('');
  const [pkg, setPkg] = useState(null);
  const [date, setDate] = useState('');
  const [guests, setGuests] = useState(1);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  // โหลดแพ็กเกจทัวร์ผ่าน get_tour_packages() (ดูไฟล์ book_tour.sql)
  useEffect(() => {
    supabase.rpc('get_tour_packages').then(({ data, error }) => {
      if (error) { setPkgsErr(error.message); return; }
      setPkgsErr(''); setPkgs(data || []); setPkg((data || [])[0] || null);
    });
  }, []);

  const max = pkg?.max_capacity || 1;
  const g = Math.min(max, Math.max(1, Math.floor(+guests || 0)));
  const total = pkg ? Number(pkg.price) * g : 0;
  const submit = async (e) => {
    e.preventDefault();
    if (!session) return onAuth();
    if (!pkg) return;
    setBusy(true); setErr('');
    const { data, error } = await supabase.rpc('book_tour', { p_package_id: pkg.package_id, p_tour_date: date, p_guests: g });
    setBusy(false);
    if (error) return setErr(error.message);
    onDone(`จองทัวร์สำเร็จ #${data.booking_id} — ${pkg.package_name}, ${g} ท่าน · ${thb(data.total ?? total)}${data.guide_name ? ` · ไกด์ ${data.guide_name}` : ''}`);
  };
  return (
    <section id="tours" className="sec">
      <Head eyebrow="จองทัวร์" title="Journeys," em="Guided by Locals" />
      <div className="split">
        <div className="cars scroll rv">
          {pkgsErr && <p className="ad-err">โหลดข้อมูลทัวร์ไม่สำเร็จ: {pkgsErr}</p>}
          {!pkgsErr && pkgs.length === 0 && <p className="muted">ขณะนี้ยังไม่มีแพ็กเกจทัวร์</p>}
          {pkgs.map((p) => (
            <button type="button" key={p.package_id} className={`car ${pkg?.package_id === p.package_id ? 'on' : ''}`} onClick={() => { setPkg(p); setGuests(1); }}>
              <small>{p.destination} · {p.duration_hours} ชั่วโมง</small><h3>{p.package_name}</h3>
              <span>สูงสุด {p.max_capacity} ท่าน · {thb(p.price)} / ท่าน</span>
            </button>
          ))}
        </div>
        <form className="panel rv" onSubmit={submit}>
          <Field label="วันที่เดินทาง" type="date" min={today} required value={date} onChange={(e) => setDate(e.target.value)} />
          <Field label={`จำนวนผู้เดินทาง (สูงสุด ${max})`} type="number" min="1" max={max} required value={guests} onChange={(e) => setGuests(e.target.value)} />
          <div className="sum"><span>{pkg ? `${pkg.package_name} × ${g} ท่าน` : 'เลือกแพ็กเกจ'}</span><b>{thb(total)}</b></div>
          {err && <p className="ad-err">{err}</p>}
          <button className="btn fill" disabled={busy || !pkg}>{busy ? '…' : session ? 'จองทัวร์' : 'เข้าสู่ระบบเพื่อจองทัวร์'}</button>
        </form>
      </div>
    </section>
  );
}

function DiningTeaser() {
  return (
    <section id="dining" className="sec dark">
      <Head eyebrow="สั่งอาหารถึงห้อง" title="The Menu," em="Served to Your Door" />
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
  const { unlocked, refresh } = useAccess(session);
  const open = unlocked === true; // ปลดล็อกบริการอื่นหลังจ่ายมัดจำห้องแล้วเท่านั้น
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
  }, [rooms.length, open]);

  const notify = (m) => { setBooking(null); refresh(); setTick((t) => t + 1); setToast(m); setTimeout(() => setToast(''), 7000); };
  const shown = rooms.filter((r) => r.capacity >= stay.guests);
  const left = (r) => (avail ? avail[r.id] ?? 0 : null);

  return (
    <div className="app">
      <header className={`nav ${solid ? 'solid' : ''}`}>
        <a href="#top" className="brand"><b>DEL LUNA</b><small>HOTEL</small></a>
        <nav><a href="#suites">จองห้อง</a>{open && <><a href="#chauffeur">จองรถ</a><a href="#tours">จองทัวร์</a><Link to="/menu">สั่งอาหาร</Link></>}</nav>
        <div className="nav-r">
          {isAdmin && <Link to="/admin" className="btn ghost">ผู้ดูแลระบบ</Link>}
          {session
            ? <><Avatar user={session.user} to="/profile" /><button className="btn ghost" onClick={() => supabase.auth.signOut()}>ออกจากระบบ</button></>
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
        <a href="#suites" className="qa rv"><h3>จองห้องพัก</h3><p>เลือกห้อง เลือกวันเข้าพัก แล้วชำระเงินมัดจำเพื่อยืนยัน</p><i>→</i></a>
        {open ? <>
          <a href="#chauffeur" className="qa rv"><h3>จองรถ</h3><p>รถหรูพร้อมคนขับส่วนตัว รับ-ส่งทั่วกรุงเทพฯ</p><i>→</i></a>
          <a href="#tours" className="qa rv"><h3>จองทัวร์</h3><p>แพ็กเกจเที่ยวพร้อมไกด์ท้องถิ่น เลือกวันได้เอง</p><i>→</i></a>
          <Link to="/menu" className="qa rv"><h3>สั่งอาหาร</h3><p>รูมเซอร์วิส เสิร์ฟถึงห้องพักของคุณ</p><i>→</i></Link>
        </> : (
          <div className="qa rv" style={{ cursor: 'default' }}><h3>บริการเสริม</h3><p>จองรถ ทัวร์ และสั่งอาหาร จะเปิดให้ใช้หลังจองห้องและชำระเงินมัดจำแล้ว</p></div>
        )}
      </section>

      <div className="marquee"><div>{Array(6).fill('DEL LUNA HOTEL ✦ LUXURY HOTEL ✦ BANGKOK ✦ BEYOND ORDINARY ✦ ').join('')}</div></div>

      <section id="suites" className="sec">
        <Head eyebrow="จองห้องพัก" title="Suites &" em="Sanctuaries" />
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

      {open && <>
        <Chauffeur session={session} onAuth={() => setAuthOpen(true)} onDone={notify} />
        <Tours session={session} onAuth={() => setAuthOpen(true)} onDone={notify} />
        <DiningTeaser />
      </>}

      <section id="experiences" className="sec">
        <Head eyebrow="THE DEL LUNA EXPERIENCE" title="Curated" em="Privileges" />
        <div className="xp">{XP.map(([, t, d]) => <div key={t} className="rv"><h3>{t}</h3><p>{d}</p></div>)}</div>
      </section>

      <footer>
        <a href="#top" className="brand"><b>DEL LUNA</b><small>HOTEL</small></a>
        <p>© 2026 DEL LUNA HOTEL. ALL RIGHTS RESERVED.</p>
        <Link to="/admin" className="staff">สำหรับเจ้าหน้าที่</Link>
      </footer>

      {booking && <BookingModal room={booking} stay={stay} user={session?.user} token={session?.access_token} onClose={() => setBooking(null)} onDone={notify} onPaid={refresh} />}
      {authOpen && !session && <Modal narrow onClose={() => setAuthOpen(false)}><AuthForm onDone={() => setAuthOpen(false)} /></Modal>}
      {toast && <div className="toast"><span>✦</span>{toast}</div>}
      <ChatWidget />
    </div>
  );
}
