import { useState, useEffect, useMemo } from 'react';
import { Link } from 'react-router-dom';
import { supabase } from './supabaseClient';
import { useAuth, AuthForm, Avatar } from './Auth';
import ChatWidget from './components/ChatWidget';
import { Pic, foodImage } from './media';
import { useAccess } from './access';
import './App.css';
import './Menu.css';

const thb = (n) => '฿' + Number(n || 0).toLocaleString();

export default function Menu() {
  const { session, isAdmin } = useAuth();
  const { unlocked } = useAccess(session);
  const [items, setItems] = useState(null); // null = กำลังโหลด
  const [loadErr, setLoadErr] = useState('');
  const [cat, setCat] = useState('ทั้งหมด');
  const [q, setQ] = useState('');
  const [cart, setCart] = useState({});
  const [room, setRoom] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState('');
  const [authOpen, setAuthOpen] = useState(false);
  const [solid, setSolid] = useState(false);

  useEffect(() => {
    window.scrollTo(0, 0);
    const onScroll = () => setSolid(window.scrollY > 40);
    window.addEventListener('scroll', onScroll);
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    supabase.from('menu_items')
      .select('*, categories(category_name)')
      .order('category_id').order('menu_id')
      .then(({ data, error }) => {
        if (error) setLoadErr(error.message);
        setItems((data || []).map((m) => ({ ...m, cat: m.categories?.category_name || `หมวด ${m.category_id}` })));
      })
      .catch((e) => { setLoadErr(e.message); setItems([]); });
  }, []);

  // รายชื่อหมวด (คงลำดับตาม category_id) + จำนวนรายการในแต่ละหมวด
  const cats = useMemo(() => {
    const map = new Map();
    (items || []).forEach((m) => map.set(m.cat, (map.get(m.cat) || 0) + 1));
    return [['ทั้งหมด', (items || []).length], ...map.entries()];
  }, [items]);

  const shown = useMemo(() => {
    const kw = q.trim().toLowerCase();
    return (items || []).filter((m) => (cat === 'ทั้งหมด' || m.cat === cat) && (!kw || m.item_name.toLowerCase().includes(kw)));
  }, [items, cat, q]);

  // จัดกลุ่มตามหมวดสำหรับแสดงผล
  const groups = useMemo(() => {
    const g = new Map();
    shown.forEach((m) => { if (!g.has(m.cat)) g.set(m.cat, []); g.get(m.cat).push(m); });
    return [...g.entries()];
  }, [shown]);

  const lines = (items || []).filter((m) => cart[m.menu_id]);
  const count = lines.reduce((s, m) => s + cart[m.menu_id], 0);
  const total = lines.reduce((s, m) => s + m.price * cart[m.menu_id], 0);
  const add = (id, d) => setCart((c) => ({ ...c, [id]: Math.max(0, (c[id] || 0) + d) }));

  const order = async (e) => {
    e.preventDefault();
    if (!session) return setAuthOpen(true);
    setBusy(true); setErr('');
    const { data, error } = await supabase.rpc('place_room_service', {
      p_room_number: room.trim(),
      p_items: lines.map((m) => ({ menu_id: m.menu_id, qty: cart[m.menu_id] })),
    });
    setBusy(false);
    if (error) return setErr(error.message);
    setCart({}); setRoom('');
    setToast(`สั่งอาหารสำเร็จ #${data.order_id} — ห้อง ${room} · ${thb(data.total)} · รอโรงแรมรับออเดอร์ (ดูสถานะได้ที่โปรไฟล์)`);
    setTimeout(() => setToast(''), 7000);
  };

  return (
    <div className="app menu-page">
      <header className={`nav ${solid ? 'solid' : ''}`}>
        <Link to="/" className="brand"><b>DEL LUNA</b><small>HOTEL</small></Link>
        <nav><a href="/#suites">จองห้อง</a>{unlocked === true && <><a href="/#chauffeur">จองรถ</a><a href="/#tours">จองทัวร์</a><Link to="/menu" className="cur">สั่งอาหาร</Link></>}</nav>
        <div className="nav-r">
          {isAdmin && <Link to="/admin" className="btn ghost">ผู้ดูแลระบบ</Link>}
          {session
            ? <><Avatar user={session.user} to="/profile" /><button className="btn ghost" onClick={() => supabase.auth.signOut()}>ออกจากระบบ</button></>
            : <button className="btn ghost" onClick={() => setAuthOpen(true)}>เข้าสู่ระบบ</button>}
        </div>
      </header>

      {unlocked !== true ? (
        <main className="menu-main">
          <div className="head">
            <span className="eyebrow">IN-ROOM DINING · รูมเซอร์วิส</span>
            <h2>{unlocked === null ? 'กำลังตรวจสอบสิทธิ์…' : <>สั่งอาหารได้หลัง<em>จองห้องและชำระมัดจำ</em></>}</h2><i className="rule" />
          </div>
          {unlocked === false && (
            <div className="menu-teaser">
              <p>เมนูรูมเซอร์วิสจะเปิดให้ผู้เข้าพักที่จองห้องและชำระเงินมัดจำแล้วเท่านั้น</p>
              <Link to="/#suites" className="btn fill">ไปจองห้องพัก →</Link>
              {!session && <button className="btn ghost" onClick={() => setAuthOpen(true)}>เข้าสู่ระบบ</button>}
            </div>
          )}
        </main>
      ) : (
      <main className="menu-main">
        <div className="head">
          <span className="eyebrow">IN-ROOM DINING · รูมเซอร์วิส</span>
          <h2>The Menu, <em>Served to Your Door</em></h2>
          <i className="rule" />
        </div>

        <div className="menu-tools">
          <input className="menu-search" type="search" placeholder="ค้นหาเมนู เช่น ต้มยำ, salad, coffee…" value={q} onChange={(e) => setQ(e.target.value)} />
          <div className="tabs menu-tabs">
            {cats.map(([k, n]) => (
              <button key={k} className={k === cat ? 'on' : ''} onClick={() => setCat(k)}>{k} <i>{n}</i></button>
            ))}
          </div>
        </div>

        <div className="split dine menu-split">
          <div>
            {loadErr && <p className="ad-err">โหลดเมนูไม่สำเร็จ: {loadErr}</p>}
            {items === null && <p className="muted">กำลังโหลดเมนู…</p>}
            {items && !items.length && !loadErr && <p className="muted">ยังไม่มีเมนูในระบบ</p>}
            {items && items.length > 0 && !shown.length && <p className="muted">ไม่พบเมนูที่ค้นหา</p>}
            {groups.map(([name, list]) => (
              <section key={name} className="menu-group">
                {cat === 'ทั้งหมด' && <h3 className="menu-cat">{name}</h3>}
                <div className="menu-grid">
                  {list.map((m) => {
                    const out = m.is_available === false;
                    return (
                      <div className={`dish ${out ? 'out' : ''}`} key={m.menu_id}>
                        <Pic className="dish-pic" src={foodImage(m)} alt={m.item_name} />
                        <div className="dish-tx"><h4>{m.item_name}<s /><b>{thb(m.price)}</b></h4>{out && <p>หมดชั่วคราว</p>}</div>
                        {!out && (
                          <div className="qty">
                            <button onClick={() => add(m.menu_id, -1)}>−</button>
                            <span>{cart[m.menu_id] || 0}</span>
                            <button onClick={() => add(m.menu_id, 1)}>+</button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </section>
            ))}
          </div>

          <form className="panel sticky" onSubmit={order}>
            <span className="eyebrow">รายการสั่งอาหาร {count > 0 && `· ${count} รายการ`}</span>
            {lines.length === 0 && <p className="muted">ยังไม่มีรายการ — เลือกเมนูจากด้านซ้าย</p>}
            <div className="cart-lines">
              {lines.map((m) => <div className="line" key={m.menu_id}><span>{cart[m.menu_id]} × {m.item_name}</span><b>{thb(m.price * cart[m.menu_id])}</b></div>)}
            </div>
            <label className="fld"><span>หมายเลขห้อง</span><input required placeholder="เช่น 101" value={room} onChange={(e) => setRoom(e.target.value)} /></label>
            <div className="sum"><span>รวม</span><b>{thb(total)}</b></div>
            {err && <p className="ad-err">{err}</p>}
            <button className="btn fill" disabled={!total || busy}>{busy ? '…' : session ? 'สั่งอาหาร' : 'เข้าสู่ระบบเพื่อสั่งอาหาร'}</button>
          </form>
        </div>
      </main>
      )}

      <footer>
        <Link to="/" className="brand"><b>DEL LUNA</b><small>HOTEL</small></Link>
        <p>© 2026 DEL LUNA HOTEL. ALL RIGHTS RESERVED.</p>
      </footer>

      {authOpen && !session && (
        <div className="modal-bg" onClick={() => setAuthOpen(false)}>
          <div className="modal narrow" onClick={(e) => e.stopPropagation()}>
            <button className="x" onClick={() => setAuthOpen(false)}>×</button>
            <AuthForm onDone={() => setAuthOpen(false)} />
          </div>
        </div>
      )}
      {toast && <div className="toast"><span>✦</span>{toast}</div>}
      <ChatWidget />
    </div>
  );
}