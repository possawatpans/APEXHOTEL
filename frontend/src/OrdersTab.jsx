import { useState, useEffect, useCallback, useMemo } from 'react';
import { supabase } from './supabaseClient';

const thb = (n) => '฿' + Number(n || 0).toLocaleString();
const dTime = (d) => (d ? new Date(d).toLocaleString('th-TH', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '-');
const ST = {
  pending: ['รอรับออเดอร์', 'wait'], preparing: ['กำลังเตรียม', 'ok'],
  delivered: ['ส่งมอบแล้ว', 'done'], cancelled: ['ยกเลิก', 'bad'],
};
const FILTERS = [['pending', 'รอรับออเดอร์'], ['preparing', 'กำลังเตรียม'], ['delivered', 'ส่งมอบแล้ว'], ['cancelled', 'ยกเลิก'], ['all', 'ทั้งหมด']];
const staffName = (s) => s.name ?? s.full_name ?? s.staff_name ?? ([s.first_name, s.last_name].filter(Boolean).join(' ') || `#${s.staff_id ?? s.id}`);

export default function OrdersTab() {
  const [orders, setOrders] = useState(null);
  const [lines, setLines] = useState({});   // order_id -> [{name, qty, price}]
  const [roomNo, setRoomNo] = useState({}); // room_id -> room_number
  const [staff, setStaff] = useState([]);
  const [pickStaff, setPickStaff] = useState({}); // order_id -> staff_id ที่เลือก
  const [filter, setFilter] = useState('pending');
  const [askCancel, setAskCancel] = useState(null); // { id, reason }
  const [busy, setBusy] = useState(null);
  const [err, setErr] = useState('');

  const load = useCallback(async () => {
    const o = await supabase.from('room_service_orders').select('*').order('order_id', { ascending: false }).limit(200);
    if (o.error) { setErr(o.error.message); setOrders([]); return; }
    const list = o.data || [];
    setOrders(list);
    const ids = list.map((x) => x.order_id);
    const [d, m, r, s] = await Promise.all([
      ids.length ? supabase.from('order_details').select('*').in('order_id', ids) : { data: [] },
      supabase.from('menu_items').select('menu_id,item_name'),
      supabase.from('rooms').select('*'),
      supabase.from('staff').select('*'),
    ]);
    const names = Object.fromEntries((m.data || []).map((x) => [x.menu_id, x.item_name]));
    const by = {};
    (d.data || []).forEach((x) => { (by[x.order_id] ||= []).push({ name: names[x.menu_id] || `เมนู #${x.menu_id}`, qty: x.quantity ?? x.qty ?? 1, price: x.unit_price ?? x.price ?? 0 }); });
    setLines(by);
    setRoomNo(Object.fromEntries((r.data || []).map((x) => [x.room_id ?? x.id, x.room_number])));
    setStaff(s.data || []);
  }, []);

  useEffect(() => {
    load();
    const t = setInterval(load, 10000); // ดึงออเดอร์ใหม่อัตโนมัติทุก 10 วินาที
    return () => clearInterval(t);
  }, [load]);

  const counts = useMemo(() => {
    const c = { all: (orders || []).length };
    (orders || []).forEach((o) => { c[o.status] = (c[o.status] || 0) + 1; });
    return c;
  }, [orders]);
  const shown = (orders || []).filter((o) => filter === 'all' || o.status === filter);

  // เปลี่ยนสถานะ — กรอง status เดิมไว้ด้วย กันกรณีแอดมินสองคนกดพร้อมกัน
  const act = async (o, patch) => {
    setBusy(o.order_id); setErr('');
    const { data, error } = await supabase.from('room_service_orders').update(patch).eq('order_id', o.order_id).eq('status', o.status).select();
    setBusy(null);
    if (error) return setErr(error.message);
    if (!data?.length) setErr(`ออเดอร์ #${o.order_id} ถูกเปลี่ยนสถานะไปแล้ว หรือไม่มีสิทธิ์แก้ไข`);
    setAskCancel(null);
    load();
  };
  const accept = (o) => act(o, { status: 'preparing', preparing_at: new Date().toISOString(), ...(pickStaff[o.order_id] ? { staff_id: Number(pickStaff[o.order_id]) } : {}) });
  const deliver = (o) => act(o, { status: 'delivered', delivered_at: new Date().toISOString() });
  const cancel = (o) => act(o, { status: 'cancelled', cancelled_at: new Date().toISOString(), cancel_reason: askCancel?.reason?.trim() || null });

  return (
    <section className="pn-card">
      <div className="pn-card-h">
        <div><h2>ออเดอร์อาหาร <em>(Room Service)</em></h2><p>ออเดอร์ใหม่จะขึ้นสถานะ “รอรับออเดอร์” — กดรับเพื่อส่งเข้าครัว แล้วกดส่งมอบเมื่อเสิร์ฟเสร็จ · รีเฟรชอัตโนมัติทุก 10 วินาที</p></div>
        <button className="btn ghost" onClick={load}>↻ รีเฟรช</button>
      </div>
      <div className="pn-pills">
        {FILTERS.map(([k, t]) => <button key={k} className={filter === k ? 'on' : ''} onClick={() => setFilter(k)}>{t} ({counts[k] || 0})</button>)}
      </div>
      {err && <p className="ad-err pn-err">⚠ {err}</p>}
      {orders === null && <p className="muted">กำลังโหลด…</p>}
      {orders && !shown.length && <p className="muted" style={{ padding: '2rem 0', textAlign: 'center' }}>ไม่มีออเดอร์ในสถานะนี้</p>}
      <div style={{ display: 'grid', gap: '1rem', gridTemplateColumns: 'repeat(auto-fill,minmax(320px,1fr))' }}>
        {shown.map((o) => {
          const [label, cls] = ST[o.status] || [o.status, 'wait'];
          const items = lines[o.order_id] || [];
          const h = staff.find((s) => (s.staff_id ?? s.id) === o.staff_id);
          return (
            <article key={o.order_id} style={{ border: '1px solid var(--line)', padding: '1.2rem 1.3rem', display: 'flex', flexDirection: 'column', gap: '.7rem', background: 'rgba(201,169,110,.04)' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '.5rem' }}>
                <h3 style={{ fontFamily: 'var(--serif)', fontWeight: 400, fontSize: '1.3rem' }}>#{o.order_id} <i style={{ color: 'var(--mute)', fontSize: '.9rem' }}>· ห้อง {roomNo[o.room_id] ?? o.room_id}</i></h3>
                <span className={`badge ${cls}`} style={{ fontSize: '.72rem', padding: '.2rem .8rem', borderRadius: 999, border: '1px solid' }}>{label}</span>
              </div>
              <small style={{ color: 'var(--mute)' }}>สั่งเมื่อ {dTime(o.order_date)}{h ? ` · ผู้รับผิดชอบ ${staffName(h)}` : ''}</small>
              <ul style={{ listStyle: 'none', display: 'grid', gap: '.25rem', fontSize: '.88rem' }}>
                {items.length ? items.map((l, i) => <li key={i} style={{ display: 'flex', justifyContent: 'space-between' }}><span>{l.qty} × {l.name}</span><span>{thb(l.qty * l.price)}</span></li>) : <li style={{ color: 'var(--mute)' }}>ไม่พบรายการอาหาร</li>}
              </ul>
              <div style={{ display: 'flex', justifyContent: 'space-between', borderTop: '1px solid var(--line)', paddingTop: '.6rem' }}><span>รวม</span><b style={{ color: 'var(--gold2)' }}>{thb(o.total_amount)}</b></div>
              {o.status === 'cancelled' && o.cancel_reason && <small style={{ color: '#e58b8b' }}>เหตุผล: {o.cancel_reason}</small>}

              {o.status === 'pending' && (
                <>
                  {staff.length > 0 && (
                    <label className="fld"><span>ผู้รับผิดชอบ (ไม่บังคับ)</span>
                      <select value={pickStaff[o.order_id] || ''} onChange={(e) => setPickStaff({ ...pickStaff, [o.order_id]: e.target.value })} style={{ background: '#14100a', color: 'var(--ink)', border: '1px solid var(--line)', padding: '.5rem', colorScheme: 'dark' }}>
                        <option value="">— ไม่ระบุ —</option>
                        {staff.map((s) => <option key={s.staff_id ?? s.id} value={s.staff_id ?? s.id}>{staffName(s)}</option>)}
                      </select></label>
                  )}
                  <div style={{ display: 'flex', gap: '.6rem' }}>
                    <button className="btn fill" disabled={busy === o.order_id} onClick={() => accept(o)}>{busy === o.order_id ? '…' : 'รับออเดอร์'}</button>
                    <button className="btn ghost" disabled={busy === o.order_id} onClick={() => setAskCancel({ id: o.order_id, reason: '' })}>ปฏิเสธ</button>
                  </div>
                </>
              )}
              {o.status === 'preparing' && (
                <div style={{ display: 'flex', gap: '.6rem' }}>
                  <button className="btn fill" disabled={busy === o.order_id} onClick={() => deliver(o)}>{busy === o.order_id ? '…' : 'ส่งมอบแล้ว'}</button>
                  <button className="btn ghost" disabled={busy === o.order_id} onClick={() => setAskCancel({ id: o.order_id, reason: '' })}>ยกเลิก</button>
                </div>
              )}
              {askCancel?.id === o.order_id && (
                <div style={{ display: 'grid', gap: '.5rem' }}>
                  <input placeholder="เหตุผล เช่น วัตถุดิบหมด" value={askCancel.reason} onChange={(e) => setAskCancel({ ...askCancel, reason: e.target.value })} style={{ background: 'transparent', border: '1px solid var(--line)', color: 'var(--ink)', padding: '.6rem .8rem', font: 'inherit', outline: 0 }} />
                  <div style={{ display: 'flex', gap: '.6rem' }}>
                    <button className="btn danger" disabled={busy === o.order_id} onClick={() => cancel(o)}>ยืนยันยกเลิกออเดอร์</button>
                    <button className="btn ghost" onClick={() => setAskCancel(null)}>ไม่ยกเลิก</button>
                  </div>
                </div>
              )}
            </article>
          );
        })}
      </div>
    </section>
  );
}
