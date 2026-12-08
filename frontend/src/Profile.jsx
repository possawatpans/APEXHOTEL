import { useState, useEffect, useCallback, useRef } from 'react';
import { Link } from 'react-router-dom';
import { supabase } from './supabaseClient';
import { useAuth, AuthForm, Avatar } from './Auth';
import { useAccess } from './access';
import ReviewModal, { Stars } from './Review';
import './App.css';
import './Profile.css';

const thb = (n) => '฿' + Number(n || 0).toLocaleString();
const dShort = (d) => (d ? new Date(`${String(d).slice(0, 10)}T00:00:00`).toLocaleDateString('th-TH', { day: 'numeric', month: 'short', year: 'numeric' }) : '-');
const dTime = (d) => (d ? new Date(d).toLocaleString('th-TH', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '-');
const STATUS = {
  confirmed: ['ยืนยันแล้ว', 'ok'], pending: ['รอดำเนินการ', 'wait'], checked_in: ['เช็คอินแล้ว', 'ok'],
  completed: ['เสร็จสิ้น', 'done'], preparing: ['กำลังเตรียม', 'wait'], delivered: ['เสิร์ฟแล้ว', 'done'], checked_out: ['เช็คเอาท์แล้ว', 'done'], cancelled: ['ยกเลิกแล้ว', 'bad'], canceled: ['ยกเลิกแล้ว', 'bad'],
};
const TYPE = { room: 'ค่าห้องพัก', car: 'ค่าเช่ารถ', tour: 'ค่าทัวร์', food: 'ค่าอาหาร' };
const METHODS = { credit_card: 'บัตรเครดิต', bank_transfer: 'โอนเงิน', cash: 'เงินสด (ชำระที่เคาน์เตอร์)' };
// หาการจองห้องที่ "ชำระครบทุกรายการแล้ว" และยังไม่เคยรีวิว (ใช้การจองล่าสุด)
const pickReviewable = (d) => {
  const items = d?.bill?.items || [];
  if (!items.length || items.some((i) => !i.paid)) return null;
  const done = new Set((d.reviews || []).map((r) => String(r.booking_id)));
  const paidRoom = new Set(items.filter((i) => i.item_type === 'room').map((i) => String(i.item_id)));
  const ok = (d.rooms || []).filter((r) => !['cancelled', 'canceled'].includes(String(r.status || '').toLowerCase())
    && paidRoom.has(String(r.booking_id)) && !done.has(String(r.booking_id)));
  return ok.sort((a, b) => Number(b.booking_id) - Number(a.booking_id))[0] || null;
};
const Badge = ({ s }) => { const [t, c] = STATUS[String(s || '').toLowerCase()] || [s || '-', 'wait']; return <span className={`badge ${c}`}>{t}</span>; };

export default function Profile() {
  const { session, isAdmin } = useAuth();
  const { unlocked } = useAccess(session);
  const [data, setData] = useState(null);
  const [loadErr, setLoadErr] = useState('');
  const [tab, setTab] = useState('rooms');
  const [ask, setAsk] = useState(null);   // `${kind}:${id}` ที่กำลังรอยืนยันการยกเลิก
  const [busy, setBusy] = useState('');
  const [msg, setMsg] = useState({ t: '', ok: true });
  const fileRef = useRef(null);
  const [upBusy, setUpBusy] = useState(false);
  const [sel, setSel] = useState({});          // รายการที่ติ๊กเลือกชำระ `${type}:${id}`
  const [method, setMethod] = useState('credit_card');
  const [reviewFor, setReviewFor] = useState(null); // การจองที่กำลังเปิดหน้าต่างรีวิว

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
    const [main, carRes, tourRes, orderRes, billRes, revRes] = await Promise.all([supabase.rpc('get_my_bookings'), supabase.rpc('get_my_car_bookings'), supabase.rpc('get_my_tour_bookings'), supabase.rpc('get_my_orders'), supabase.rpc('get_my_bill'), supabase.rpc('get_my_reviews')]);
    // แยก error ของห้อง/รถ เพื่อไม่ให้ฝั่งหนึ่งพังแล้วอีกฝั่งหายไปด้วย
    const errs = [];
    if (main.error) errs.push(`ห้องพัก: ${main.error.message}`);
    if (carRes.error) errs.push(`รถ: ${carRes.error.message}`);
    if (tourRes.error) errs.push(`ทัวร์: ${tourRes.error.message}`);
    if (orderRes.error) errs.push(`อาหาร: ${orderRes.error.message}`);
    if (billRes.error) errs.push(`ค่าใช้จ่าย: ${billRes.error.message}`);
    setLoadErr(errs.join(' | '));
    // รีวิวไม่นับเป็น error หลัก: ถ้ายังไม่ได้รัน reviews.sql หน้าโปรไฟล์ต้องยังใช้งานได้ตามปกติ
    const next = {
      profile: main.data?.profile || null,
      rooms: main.data?.rooms || [],
      cars: carRes.data || [],
      tours: tourRes.data || [],
      orders: orderRes.data || [],
      bill: billRes.data || { items: [], total_unpaid: 0, total_paid: 0 },
      reviews: Array.isArray(revRes.data) ? revRes.data : [],
    };
    setData(next);
    return next;
  }, []);

  useEffect(() => { window.scrollTo(0, 0); }, []);
  useEffect(() => { if (session) load(); }, [session, load]);

  const cancel = async (kind, id) => {
    setBusy(`${kind}:${id}`); setMsg({ t: '', ok: true });
    const { error } = await supabase.rpc({ room: 'cancel_my_room_booking', car: 'cancel_my_car_booking', tour: 'cancel_my_tour_booking', order: 'cancel_my_order' }[kind], { p_booking_id: id });
    setBusy(''); setAsk(null);
    if (error) return setMsg({ t: error.message, ok: false });
    setMsg({ t: kind === 'order' ? `ยกเลิกออเดอร์อาหาร #${id} เรียบร้อยแล้ว` : `ยกเลิกการจอง #${id} เรียบร้อยแล้ว`, ok: true });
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
    return <button className="btn ghost" onClick={() => setAsk(k)}>{kind === 'order' ? 'ยกเลิกออเดอร์' : 'ยกเลิกการจอง'}</button>;
  };

  const nav = (
    <header className="nav solid">
      <Link to="/" className="brand"><b>DEL LUNA</b><small>HOTEL</small></Link>
      <nav><a href="/#suites">จองห้อง</a>{unlocked === true && <><a href="/#chauffeur">จองรถ</a><a href="/#tours">จองทัวร์</a><Link to="/menu">สั่งอาหาร</Link></>}</nav>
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
  const orders = data?.orders || [];
  const bill = data?.bill || { items: [], total_unpaid: 0, total_paid: 0 };
  const reviews = data?.reviews || [];
  const canReview = data ? pickReviewable(data) : null;
  const list = { rooms, cars, tours, orders, bill: bill.items }[tab] || [];
  const EMPTY = { rooms: ['ห้องพัก', '/#suites', 'เลือกห้องพัก'], cars: ['รถ', '/#chauffeur', 'จองรถ'], tours: ['ทัวร์', '/#tours', 'เลือกแพ็กเกจทัวร์'], orders: ['อาหาร', '/menu', 'สั่งอาหาร'], bill: ['ค่าใช้จ่าย', '/', 'กลับหน้าหลัก'] };

  // ---- ค่าใช้จ่าย ----
  const kOf = (i) => `${i.item_type}:${i.item_id}`;
  const unpaid = bill.items.filter((i) => !i.paid);
  const picked = unpaid.filter((i) => sel[kOf(i)]);
  const pickedTotal = picked.reduce((s, i) => s + Number(i.amount), 0);
  const byType = Object.keys(TYPE).map((t) => [t, unpaid.filter((i) => i.item_type === t).reduce((s, i) => s + Number(i.amount), 0)]);
  const pay = async (rows) => {
    if (!rows.length) return;
    setBusy('pay'); setMsg({ t: '', ok: true });
    const { data: r, error } = await supabase.rpc('pay_my_bill', { p_items: rows.map((i) => ({ type: i.item_type, id: i.item_id })), p_method: method });
    setBusy('');
    if (error) return setMsg({ t: error.message, ok: false });
    setSel({});
    setMsg({ t: `ชำระเงินสำเร็จ ${r.paid_count} รายการ · ${thb(r.total)}`, ok: true });
    const fresh = await load();
    // ชำระครั้งสุดท้ายแล้ว (ไม่มียอดค้าง) → เปิดหน้าต่างรีวิวให้อัตโนมัติ
    const target = pickReviewable(fresh);
    if (target) setReviewFor(target);
  };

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
          <button className={tab === 'orders' ? 'on' : ''} onClick={() => setTab('orders')}>สั่งอาหาร ({orders.length})</button>
          <button className={tab === 'bill' ? 'on' : ''} onClick={() => setTab('bill')}>ค่าใช้จ่าย{unpaid.length ? ` (ค้าง ${unpaid.length})` : ''}</button>
        </div>

        {msg.t && <p className={msg.ok ? 'auth-ok' : 'ad-err'}>{msg.t}</p>}
        {loadErr && <p className="ad-err">โหลดข้อมูลไม่สำเร็จ: {loadErr}</p>}
        {data === null && <p className="muted">กำลังโหลดการจอง…</p>}
        {data && !list.length && !loadErr && (
          <p className="muted">ยังไม่มี{EMPTY[tab][0]} — <a href={EMPTY[tab][1]} className="pf-link">{EMPTY[tab][2]}</a></p>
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
                <div><small>วันที่รับรถ</small><p>{dShort(b.start_date)}</p></div>
                <div><small>วันที่คืนรถ</small><p>{dShort(b.end_date)}</p></div>
                <div><small>จำนวนวัน</small><p>{b.days} วัน</p></div>
                <div><small>จุดรับรถ</small><p>{b.pickup_location || '-'}</p></div>
                <div><small>ยอดรวม</small><p className="gold">{thb(b.total)}</p></div>
              </div>
              <div className="pf-foot"><span className="muted">จองเมื่อ {dTime(b.created_at)}{b.notes ? ` · ${b.notes}` : ''}{b.paid ? ' · ชำระแล้ว' : ''}</span>{b.can_cancel && <Cancel kind="car" id={b.booking_id} />}</div>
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
          {tab === 'orders' && orders.map((o) => (
            <article key={o.order_id} className={`pf-item ${o.can_cancel ? '' : 'past'}`}>
              <div className="pf-top"><h3>ออเดอร์ #{o.order_id} <i>· ห้อง {o.room_number || '-'}</i></h3><Badge s={o.status} /></div>
              <div className="pf-grid">
                <div><small>สั่งเมื่อ</small><p>{dTime(o.order_date)}</p></div>
                {o.preparing_at && <div><small>เริ่มเตรียม</small><p>{dTime(o.preparing_at)}</p></div>}
                {o.delivered_at && <div><small>เสิร์ฟเมื่อ</small><p>{dTime(o.delivered_at)}</p></div>}
                {o.cancelled_at && <div><small>ยกเลิกเมื่อ</small><p>{dTime(o.cancelled_at)}</p></div>}
                {!o.delivered_at && !o.cancelled_at && <div><small>คาดว่าจะได้รับ</small><p>{dTime(o.eta)}</p></div>}
                <div><small>ยอดรวม</small><p className="gold">{thb(o.total)}</p></div>
              </div>
              <p className="muted">{(o.items || []).map((x) => `${x.qty}× ${x.name}`).join(' · ')}</p>
              <div className="pf-foot"><span className="muted">{o.paid ? 'ชำระแล้ว' : 'ยังไม่ได้ชำระ'}{!o.can_cancel && o.status === 'preparing' ? ' · ครัวเริ่มทำแล้ว ยกเลิกไม่ได้' : ''}</span>{o.can_cancel && <Cancel kind="order" id={o.order_id} />}</div>
            </article>
          ))}

          {tab === 'bill' && data && (
            <>
              <article className="pf-item">
                <div className="pf-top"><h3>ยอดค้างชำระทั้งหมด</h3><b className="gold">{thb(bill.total_unpaid)}</b></div>
                <div className="pf-grid">
                  {byType.map(([t, v]) => <div key={t}><small>{TYPE[t]}</small><p className={v ? 'gold' : ''}>{thb(v)}</p></div>)}
                  <div><small>ชำระแล้ว</small><p>{thb(bill.total_paid)}</p></div>
                </div>
                {unpaid.length > 0 && (
                  <div className="pf-foot">
                    <select value={method} onChange={(e) => setMethod(e.target.value)}>{Object.entries(METHODS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
                    <span>
                      <button className="btn ghost" disabled={busy === 'pay'} onClick={() => pay(picked)}>{picked.length ? `ชำระที่เลือก (${thb(pickedTotal)})` : 'ชำระที่เลือก'}</button>{' '}
                      <button className="btn fill" disabled={busy === 'pay'} onClick={() => pay(unpaid)}>{busy === 'pay' ? '…' : `ชำระทั้งหมด (${thb(bill.total_unpaid)})`}</button>
                    </span>
                  </div>
                )}
              </article>
              {canReview && (
                <article className="pf-item">
                  <div className="pf-top"><h3>ขอบคุณที่ใช้บริการ <i>· ชำระครบทุกรายการแล้ว</i></h3></div>
                  <div className="pf-foot">
                    <span className="muted">รบกวนแบ่งปันประสบการณ์การเข้าพัก {canReview.room_type} ห้อง {canReview.room_number} ให้เราทราบนะครับ</span>
                    <button className="btn fill" onClick={() => setReviewFor(canReview)}>เขียนรีวิว</button>
                  </div>
                </article>
              )}
              {reviews.map((r) => (
                <article key={`rv${r.booking_id}`} className="pf-item past">
                  <div className="pf-top"><h3>รีวิวของฉัน <i>· การจอง #{r.booking_id}</i></h3><Stars n={r.rating} /></div>
                  {r.comment && <p className="rv-review">{r.comment}</p>}
                  <div className="pf-foot"><span className="muted">รีวิวเมื่อ {dTime(r.created_at)}</span></div>
                </article>
              ))}
              {bill.items.map((i) => (
                <article key={kOf(i)} className={`pf-item ${i.paid ? 'past' : ''}`}>
                  <div className="pf-top">
                    <h3>
                      {!i.paid && <input type="checkbox" checked={!!sel[kOf(i)]} onChange={(e) => setSel((s) => ({ ...s, [kOf(i)]: e.target.checked }))} />}{' '}
                      {TYPE[i.item_type]} <i>· {i.label}</i>
                    </h3>
                    <span className={`badge ${i.paid ? 'done' : 'wait'}`}>{i.paid ? 'ชำระแล้ว' : 'รอชำระ'}</span>
                  </div>
                  <div className="pf-grid">
                    <div><small>รายการ</small><p>#{i.item_id}</p></div>
                    <div><small>รายละเอียด</small><p>{i.detail || '-'}</p></div>
                    <div><small>{i.paid ? 'ชำระเมื่อ' : 'วันที่'}</small><p>{dTime(i.paid ? i.paid_at : i.item_date)}</p></div>
                    {i.paid && <div><small>วิธีชำระ</small><p>{METHODS[i.method] || i.method}</p></div>}
                    <div><small>ยอด</small><p className="gold">{thb(i.amount)}</p></div>
                  </div>
                </article>
              ))}
            </>
          )}
        </div>
      </main>
      {reviewFor && (
        <ReviewModal
          booking={reviewFor}
          onClose={() => setReviewFor(null)}
          onDone={(m) => { setReviewFor(null); setMsg({ t: m, ok: true }); setTab('bill'); load(); }}
        />
      )}
    </div>
  );
}
    