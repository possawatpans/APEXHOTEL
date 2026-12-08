import { useState, useEffect, useCallback, useMemo } from 'react';
import { supabase } from './supabaseClient';
import { Stars } from './Review';
import './Dashboard.css';

/* ---------- helpers ---------- */
const thb = (n) => '฿' + Math.round(Number(n || 0)).toLocaleString();
const num = (n) => Number(n || 0).toLocaleString();
const compact = (n) => (n >= 1e6 ? `${+(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `${+(n / 1e3).toFixed(1)}k` : String(Math.round(n)));
const toDate = (v) => {
  if (!v) return null;
  const d = /^\d{4}-\d\d-\d\d$/.test(v) ? new Date(`${v}T00:00:00`) : new Date(v);
  return Number.isNaN(d.getTime()) ? null : d;
};
const startOfDay = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
const startOfMonth = (d) => new Date(d.getFullYear(), d.getMonth(), 1);
const addMonths = (d, n) => new Date(d.getFullYear(), d.getMonth() + n, 1);
const dShort = (d) => (d ? d.toLocaleDateString('th-TH', { day: 'numeric', month: 'short', year: 'numeric' }) : '-');
const low = (v) => String(v || '').toLowerCase();
const isCancelled = (s) => ['cancelled', 'canceled'].includes(low(s));

const STATUS_TH = {
  confirmed: 'ยืนยันแล้ว', pending: 'รอดำเนินการ', checked_in: 'เช็กอินแล้ว', completed: 'เสร็จสิ้น',
  checked_out: 'เช็กเอาท์แล้ว', cancelled: 'ยกเลิก', canceled: 'ยกเลิก', preparing: 'กำลังเตรียม', delivered: 'เสิร์ฟแล้ว',
};
const TYPE_TH = { room: 'ห้องพัก', car: 'รถ', tour: 'ทัวร์', food: 'อาหาร' };
const METHOD_TH = { credit_card: 'บัตรเครดิต', bank_transfer: 'โอนเงิน', cash: 'เงินสด' };
const PALETTE = ['#c9a96e', '#7fc8a0', '#8aa4e0', '#e58b8b', '#b48ad8', '#9a9186'];

const PERIODS = [
  { k: '30d', t: '30 วัน' },
  { k: '90d', t: '90 วัน' },
  { k: '12m', t: '12 เดือน' },
  { k: 'all', t: 'ทั้งหมด' },
];

function rangeOf(key, now) {
  const tomorrow = addDays(startOfDay(now), 1);
  if (key === 'all') return { from: null, to: null, prevFrom: null, prevTo: null, tomorrow };
  const from = key === '30d' ? addDays(tomorrow, -30) : key === '90d' ? addDays(tomorrow, -90) : addMonths(now, -11);
  const len = tomorrow - from;
  return { from, to: tomorrow, prevFrom: new Date(from.getTime() - len), prevTo: from, tomorrow };
}
const inR = (d, from, to) => !!d && (!from || d >= from) && (!to || d < to);

function makeBuckets(key, r, minDate, now) {
  const out = [];
  if (key === '30d') {
    for (let i = 0; i < 30; i++) { const s = addDays(r.from, i); out.push({ s, e: addDays(s, 1), label: `${s.getDate()}/${s.getMonth() + 1}` }); }
  } else if (key === '90d') {
    for (let s = r.from; s < r.tomorrow; s = addDays(s, 7)) out.push({ s, e: addDays(s, 7), label: `${s.getDate()}/${s.getMonth() + 1}` });
  } else {
    const end = startOfMonth(now);
    let start = key === '12m' ? startOfMonth(r.from) : startOfMonth(minDate || addMonths(now, -11));
    if ((end.getFullYear() - start.getFullYear()) * 12 + end.getMonth() - start.getMonth() > 23) start = addMonths(end, -23);
    for (let s = start; s <= end; s = addMonths(s, 1)) {
      out.push({ s, e: addMonths(s, 1), label: s.toLocaleDateString('th-TH', { month: 'short', year: '2-digit' }) });
    }
  }
  return out;
}
function seriesOf(items, getD, getV, buckets) {
  const vals = buckets.map(() => 0);
  for (const it of items) {
    const d = getD(it);
    if (!d) continue;
    const i = buckets.findIndex((b) => d >= b.s && d < b.e);
    if (i >= 0) vals[i] += getV(it);
  }
  return buckets.map((b, i) => ({ label: b.label, value: vals[i] }));
}
const countBy = (items, keyFn) => {
  const m = new Map();
  for (const it of items) { const k = keyFn(it); m.set(k, (m.get(k) || 0) + 1); }
  return m;
};
const sumBy = (items, keyFn, valFn) => {
  const m = new Map();
  for (const it of items) { const k = keyFn(it); m.set(k, (m.get(k) || 0) + valFn(it)); }
  return m;
};
const toRows = (m, labelFn) => [...m.entries()].map(([k, v]) => ({ label: labelFn(k), value: v })).sort((a, b) => b.value - a.value);
const pctChange = (cur, prev) => (prev > 0 ? ((cur - prev) / prev) * 100 : null);

// ดึงข้อมูลทั้งตารางแบบแบ่งหน้า (Supabase จำกัด 1,000 แถวต่อครั้ง)
async function fetchAll(table, cols, orderBy) {
  const out = [];
  const size = 1000;
  for (let from = 0; ; from += size) {
    const { data, error } = await supabase.from(table).select(cols).order(orderBy).range(from, from + size - 1);
    if (error) return { rows: out, error: `${table}: ${error.message}` };
    out.push(...data);
    if (data.length < size) break;
  }
  return { rows: out, error: null };
}

/* ---------- charts (SVG/CSS ล้วน ไม่ใช้ไลบรารีเพิ่ม) ---------- */
function niceMax(v) {
  if (v <= 0) return 4;
  const step = v / 4;
  const mag = 10 ** Math.floor(Math.log10(step));
  const n = step / mag;
  const nice = n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10;
  return nice * mag * 4;
}

function BarChart({ data, fmt = num }) {
  const W = 640, H = 230, L = 46, R = 8, T = 12, B = 28;
  const iw = W - L - R, ih = H - T - B;
  const max = niceMax(Math.max(0, ...data.map((d) => d.value)));
  const bw = data.length ? iw / data.length : iw;
  const every = Math.ceil(data.length / 12) || 1;
  return (
    <svg className="db-svg" viewBox={`0 0 ${W} ${H}`} role="img">
      {[0, 1, 2, 3, 4].map((i) => {
        const y = T + ih - (ih * i) / 4;
        return (
          <g key={i}>
            <line x1={L} x2={W - R} y1={y} y2={y} className="db-grid" />
            <text x={L - 6} y={y + 4} textAnchor="end" className="db-ax">{compact((max * i) / 4)}</text>
          </g>
        );
      })}
      {data.map((d, i) => {
        const h = (ih * d.value) / max;
        const x = L + i * bw + bw * 0.19;
        return (
          <g key={i} className="db-bar">
            <rect x={x} y={T + ih - h} width={bw * 0.62} height={Math.max(h, 0)} rx="2"><title>{`${d.label}: ${fmt(d.value)}`}</title></rect>
            {i % every === 0 && <text x={x + bw * 0.31} y={H - 8} textAnchor="middle" className="db-ax">{d.label}</text>}
          </g>
        );
      })}
    </svg>
  );
}

function HBars({ rows, fmt = num, empty = 'ยังไม่มีข้อมูลในช่วงเวลานี้' }) {
  if (!rows.length) return <p className="muted db-empty">{empty}</p>;
  const max = Math.max(...rows.map((r) => r.value), 1);
  return (
    <div className="db-hb">
      {rows.map((r, i) => (
        <div key={r.label} className="db-hb-row">
          <span className="db-hb-l">{r.label}</span>
          <span className="db-hb-t"><i style={{ width: `${(r.value / max) * 100}%`, background: r.color || PALETTE[i % PALETTE.length] }} /></span>
          <b>{fmt(r.value)}</b>
        </div>
      ))}
    </div>
  );
}

function Donut({ rows, fmt = thb }) {
  const total = rows.reduce((a, r) => a + r.value, 0);
  if (!total) return <p className="muted db-empty">ยังไม่มีรายได้ในช่วงเวลานี้</p>;
  let acc = 0;
  return (
    <div className="db-donut">
      <svg viewBox="0 0 42 42" role="img">
        <circle cx="21" cy="21" r="15.9155" className="db-donut-bg" />
        {rows.map((r, i) => {
          const p = (r.value / total) * 100;
          const el = (
            <circle key={r.label} cx="21" cy="21" r="15.9155" fill="none" stroke={PALETTE[i % PALETTE.length]} strokeWidth="5"
              strokeDasharray={`${p} ${100 - p}`} strokeDashoffset={25 - acc}><title>{`${r.label}: ${fmt(r.value)} (${p.toFixed(1)}%)`}</title></circle>
          );
          acc += p;
          return el;
        })}
        <text x="21" y="20" textAnchor="middle" className="db-donut-n">{compact(total)}</text>
        <text x="21" y="25.5" textAnchor="middle" className="db-donut-s">บาท</text>
      </svg>
      <ul>
        {rows.map((r, i) => (
          <li key={r.label}><i style={{ background: PALETTE[i % PALETTE.length] }} />{r.label}<b>{((r.value / total) * 100).toFixed(1)}%</b><small>{fmt(r.value)}</small></li>
        ))}
      </ul>
    </div>
  );
}

function Kpi({ label, value, sub, delta }) {
  return (
    <div className="db-kpi">
      <small>{label}</small>
      <b>{value}</b>
      <span className="db-sub">
        {delta !== undefined && delta !== null && <em className={delta >= 0 ? 'up' : 'down'}>{delta >= 0 ? '▲' : '▼'} {Math.abs(delta).toFixed(1)}%</em>}
        {sub}
      </span>
    </div>
  );
}

export function computeDashboard(raw, period, now = new Date()) {
  const r = rangeOf(period, now);
  const today = startOfDay(now);

  const paid = raw.payments.filter((p) => low(p.status) === 'paid').map((p) => ({ ...p, _d: toDate(p.payment_date), _a: Number(p.amount || 0) }));
  const bks = raw.bookings.map((b) => ({ ...b, _d: toDate(b.booking_date) }));
  const liveBks = bks.filter((b) => !isCancelled(b.status));

  const minDate = [...paid.map((p) => p._d), ...bks.map((b) => b._d)].filter(Boolean).sort((a, b) => a - b)[0];
  const buckets = makeBuckets(period, r, minDate, now);

  const paidIn = paid.filter((p) => inR(p._d, r.from, r.to));
  const revenue = paidIn.reduce((a, p) => a + p._a, 0);
  const prevRevenue = r.from ? paid.filter((p) => inR(p._d, r.prevFrom, r.prevTo)).reduce((a, p) => a + p._a, 0) : null;

  const bkIn = bks.filter((b) => inR(b._d, r.from, r.to));
  const liveIn = bkIn.filter((b) => !isCancelled(b.status));
  const prevLive = r.from ? liveBks.filter((b) => inR(b._d, r.prevFrom, r.prevTo)).length : null;

  const typeOf = new Map(raw.roomTypes.map((t) => [t.room_type_id, t.type_name]));
  const roomOf = new Map(raw.rooms.map((x) => [x.room_id, x]));
  const custOf = new Map(raw.customers.map((c) => [c.customer_id, c.name]));

  const roomsTotal = raw.rooms.length;
  const occupied = raw.rooms.filter((x) => low(x.status) === 'occupied').length;
  const available = raw.rooms.filter((x) => low(x.status) === 'available').length;

  const revIn = (arr, d) => arr.filter((x) => inR(toDate(x[d]), r.from, r.to) && !isCancelled(x.status)).length;
  const services = [
    { label: 'ห้องพัก', value: liveIn.length },
    { label: 'รถ', value: revIn(raw.cars, 'created_at') },
    { label: 'ทัวร์', value: revIn(raw.tours, 'tour_date') },
    { label: 'อาหาร', value: revIn(raw.orders, 'order_date') },
  ].sort((a, b) => b.value - a.value);

  const revIn2 = reviewsIn(raw.reviews, r);
  const avg = revIn2.length ? revIn2.reduce((a, x) => a + Number(x.rating), 0) / revIn2.length : 0;
  const dist = [5, 4, 3, 2, 1].map((s) => ({ label: `${s} ★`, value: revIn2.filter((x) => Number(x.rating) === s).length }));

  const horizon = addDays(today, 8);
  const upcoming = bks
    .map((b) => ({ ...b, _in: toDate(b.check_in) }))
    .filter((b) => !isCancelled(b.status) && low(b.status) !== 'completed' && b._in && b._in >= today && b._in < horizon)
    .sort((a, b) => a._in - b._in)
    .slice(0, 8);

  const latestReviews = [...raw.reviews].sort((a, b) => (toDate(b.created_at) || 0) - (toDate(a.created_at) || 0)).slice(0, 5);

  return {
    r, revenue, prevRevenue,
    revSeries: seriesOf(paid, (p) => p._d, (p) => p._a, buckets),
    bkSeries: seriesOf(liveBks, (b) => b._d, () => 1, buckets),
    bookings: liveIn.length, prevBookings: prevLive, cancelled: bkIn.length - liveIn.length,
    cancelRate: bkIn.length ? ((bkIn.length - liveIn.length) / bkIn.length) * 100 : 0,
    byType: toRows(sumBy(paidIn, (p) => p.item_type || 'other', (p) => p._a), (k) => TYPE_TH[k] || 'อื่น ๆ'),
    byMethod: toRows(sumBy(paidIn, (p) => p.payment_method || 'other', (p) => p._a), (k) => METHOD_TH[k] || k),
    byStatus: toRows(countBy(bkIn, (b) => low(b.status)), (k) => STATUS_TH[k] || k),
    byRoomType: toRows(countBy(liveIn, (b) => typeOf.get(roomOf.get(b.room_id)?.room_type_id) || 'ไม่ระบุ'), (k) => k),
    services,
    roomsTotal, occupied, available,
    occRate: roomsTotal ? (occupied / roomsTotal) * 100 : 0,
    customers: raw.customers.length,
    newCustomers: raw.customers.filter((c) => inR(toDate(c.created_at), r.from, r.to)).length,
    avg, reviewCount: revIn2.length, dist,
    foodOpen: raw.orders.filter((o) => ['pending', 'preparing'].includes(low(o.status))).length,
    upcoming, roomOf, custOf, latestReviews,
  };
}

export function DashboardBody({ v, period }) {
  return (
    <>
      <div className="db-kpis">
        <Kpi label="รายได้ที่ชำระแล้ว" value={thb(v.revenue)} delta={v.prevRevenue === null ? null : pctChange(v.revenue, v.prevRevenue)} sub={v.prevRevenue === null ? 'ตลอดเวลา' : 'เทียบช่วงก่อนหน้า'} />
        <Kpi label="การจองห้อง" value={num(v.bookings)} delta={v.prevBookings === null ? null : pctChange(v.bookings, v.prevBookings)} sub={`ยกเลิก ${v.cancelled} (${v.cancelRate.toFixed(1)}%)`} />
        <Kpi label="ห้องที่มีผู้เข้าพักตอนนี้" value={`${v.occupied}/${v.roomsTotal}`} sub={`อัตราเข้าพัก ${v.occRate.toFixed(0)}% · ว่าง ${v.available}`} />
        <Kpi label="ลูกค้าทั้งหมด" value={num(v.customers)} sub={`ใหม่ในช่วงนี้ ${num(v.newCustomers)}`} />
        <Kpi label="คะแนนรีวิวเฉลี่ย" value={v.reviewCount ? `${v.avg.toFixed(2)} / 5` : '—'} sub={`${num(v.reviewCount)} รีวิวในช่วงนี้`} />
        <Kpi label="ออเดอร์อาหารที่รอดำเนินการ" value={num(v.foodOpen)} sub="รอรับ + กำลังเตรียม" />
      </div>

      <div className="db-cols">
        <section className="pn-card db-wide">
          <h3>รายได้ที่ชำระแล้ว <small>{PERIODS.find((p) => p.k === period)?.t}</small></h3>
          <BarChart data={v.revSeries} fmt={thb} />
        </section>

        <section className="pn-card">
          <h3>สัดส่วนรายได้ตามประเภท</h3>
          <Donut rows={v.byType} />
          <h4>ช่องทางการชำระเงิน</h4>
          <HBars rows={v.byMethod} fmt={thb} />
        </section>

        <section className="pn-card">
          <h3>จำนวนการจองห้อง</h3>
          <BarChart data={v.bkSeries} />
          <h4>สถานะการจองในช่วงนี้</h4>
          <HBars rows={v.byStatus} />
        </section>

        <section className="pn-card">
          <h3>ประเภทห้องที่ถูกจองมากที่สุด</h3>
          <HBars rows={v.byRoomType} />
          <h4>ปริมาณการใช้บริการ</h4>
          <HBars rows={v.services} />
        </section>

        <section className="pn-card">
          <h3>ความพึงพอใจของลูกค้า</h3>
          <div className="db-rate">
            <b>{v.reviewCount ? v.avg.toFixed(2) : '—'}</b>
            <div><Stars n={Math.round(v.avg)} /><small>{num(v.reviewCount)} รีวิว</small></div>
          </div>
          <HBars rows={v.dist.map((d, i) => ({ ...d, color: ['#7fc8a0', '#a8c97f', '#c9a96e', '#e0a070', '#e58b8b'][i] }))} />
        </section>

        <section className="pn-card">
          <h3>เช็กอินที่กำลังจะมาถึง <small>7 วันข้างหน้า</small></h3>
          {!v.upcoming.length && <p className="muted db-empty">ไม่มีการเช็กอินในช่วง 7 วันข้างหน้า</p>}
          <ul className="db-list">
            {v.upcoming.map((b) => (
              <li key={b.booking_id}>
                <div><b>{v.custOf.get(b.customer_id) || `ลูกค้า #${b.customer_id}`}</b><small>การจอง #{b.booking_id} · ห้อง {v.roomOf.get(b.room_id)?.room_number || '-'}</small></div>
                <span>{dShort(b._in)}</span>
              </li>
            ))}
          </ul>
        </section>

        <section className="pn-card db-wide">
          <h3>รีวิวล่าสุด</h3>
          {!v.latestReviews.length && <p className="muted db-empty">ยังไม่มีรีวิว</p>}
          <ul className="db-list">
            {v.latestReviews.map((x) => (
              <li key={x.review_id}>
                <div>
                  <b>{v.custOf.get(x.customer_id) || `ลูกค้า #${x.customer_id}`}</b>
                  <small className="db-cm">{x.comment || '(ไม่มีความคิดเห็น)'}</small>
                </div>
                <span><Stars n={Number(x.rating)} /></span>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </>
  );
}

/* ---------- main ---------- */
export default function Dashboard() {
  const [raw, setRaw] = useState(null);
  const [errs, setErrs] = useState([]);
  const [period, setPeriod] = useState('12m');
  const [updated, setUpdated] = useState(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setBusy(true);
    const jobs = await Promise.all([
      fetchAll('payments', 'payment_id,amount,status,payment_date,payment_method,item_type', 'payment_id'),
      fetchAll('room_bookings', 'booking_id,customer_id,room_id,status,booking_date,check_in,check_out,total_amount', 'booking_id'),
      fetchAll('rooms', 'room_id,room_number,room_type_id,status', 'room_id'),
      fetchAll('room_types', 'room_type_id,type_name', 'room_type_id'),
      fetchAll('car_bookings', 'booking_id,status,created_at,total_amount', 'booking_id'),
      fetchAll('tour_bookings', 'booking_id,status,tour_date,total_amount', 'booking_id'),
      fetchAll('room_service_orders', 'order_id,status,order_date,total_amount', 'order_id'),
      fetchAll('reviews', 'review_id,customer_id,rating,comment,created_at', 'review_id'),
      fetchAll('customers', 'customer_id,name,created_at', 'customer_id'),
    ]);
    const [payments, bookings, rooms, roomTypes, cars, tours, orders, reviews, customers] = jobs.map((j) => j.rows);
    setRaw({ payments, bookings, rooms, roomTypes, cars, tours, orders, reviews, customers });
    setErrs(jobs.map((j) => j.error).filter(Boolean));
    setUpdated(new Date());
    setBusy(false);
  }, []);

  useEffect(() => {
    load();
    const t = setInterval(load, 60000);
    return () => clearInterval(t);
  }, [load]);

  const v = useMemo(() => (raw ? computeDashboard(raw, period) : null), [raw, period]);

  return (
    <div className="db">
      <section className="pn-card db-head">
        <div>
          <h2>แดชบอร์ด <em>(Dashboard)</em></h2>
          <p className="muted">ภาพรวมรายได้ การจอง และความพึงพอใจของลูกค้า{updated ? ` · อัปเดตล่าสุด ${updated.toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' })}` : ''}</p>
        </div>
        <div className="db-tools">
          <div className="pn-pills">
            {PERIODS.map((p) => <button key={p.k} className={period === p.k ? 'on' : ''} onClick={() => setPeriod(p.k)}>{p.t}</button>)}
          </div>
          <button className="btn ghost" onClick={load} disabled={busy}>{busy ? 'กำลังโหลด…' : 'รีเฟรช'}</button>
        </div>
      </section>

      {errs.length > 0 && <p className="ad-err">โหลดข้อมูลบางส่วนไม่สำเร็จ (ตรวจสิทธิ์ RLS ของตารางเหล่านี้): {errs.join(' | ')}</p>}
      {!v && <p className="muted">กำลังโหลดข้อมูล…</p>}

      {v && <DashboardBody v={v} period={period} />}
    </div>
  );
}

function reviewsIn(reviews, r) {
  return reviews.filter((x) => inR(toDate(x.created_at), r.from, r.to));
}
