import { useState } from 'react';
import { supabase } from './supabaseClient';
import './Review.css';

const LABELS = ['', 'ควรปรับปรุง', 'พอใช้', 'ดี', 'ดีมาก', 'ยอดเยี่ยม'];

// ดาวแสดงผลอย่างเดียว ใช้โชว์รีวิวที่เคยส่งแล้ว
export const Stars = ({ n = 0 }) => (
  <span className="rv-stars ro" aria-label={`${n} จาก 5 ดาว`}>
    {[1, 2, 3, 4, 5].map((i) => <i key={i} className={i <= n ? 'on' : ''}>★</i>)}
  </span>
);

// หน้าต่างรีวิวที่เด้งหลังชำระเงินครบทุกรายการ
// booking = { booking_id, room_type, room_number }
export default function ReviewModal({ booking, onClose, onDone }) {
  const [rating, setRating] = useState(0);
  const [hover, setHover] = useState(0);
  const [comment, setComment] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  const submit = async (e) => {
    e.preventDefault();
    if (!rating) return setErr('รบกวนเลือกจำนวนดาวก่อนส่งรีวิวนะครับ');
    setBusy(true); setErr('');
    const { error } = await supabase.rpc('submit_my_review', {
      p_booking_id: booking.booking_id,
      p_rating: rating,
      p_comment: comment.trim() || null,
    });
    setBusy(false);
    if (error) return setErr(error.message);
    onDone?.('ขอบคุณสำหรับรีวิวนะครับ ความคิดเห็นของท่านช่วยให้เราพัฒนาบริการให้ดียิ่งขึ้น');
  };

  const shown = hover || rating;

  return (
    <div className="modal-bg" onClick={busy ? undefined : onClose}>
      <div className="modal narrow" onClick={(e) => e.stopPropagation()}>
        <button className="x" onClick={onClose} disabled={busy}>×</button>
        <form className="auth-f" onSubmit={submit}>
          <span className="eyebrow">REVIEW</span>
          <h3 className="rv-title">ขอบคุณที่ใช้บริการ</h3>
          <p className="muted">
            ชำระเงินครบทุกรายการเรียบร้อยแล้วครับ รบกวนแบ่งปันประสบการณ์การเข้าพัก
            {booking?.room_type ? ` ${booking.room_type}` : ''}{booking?.room_number ? ` ห้อง ${booking.room_number}` : ''} สักเล็กน้อยนะครับ
          </p>

          <div className="rv-stars" onMouseLeave={() => setHover(0)}>
            {[1, 2, 3, 4, 5].map((i) => (
              <button
                type="button" key={i} className={i <= shown ? 'on' : ''}
                aria-label={`${i} ดาว`} onMouseEnter={() => setHover(i)} onClick={() => setRating(i)}
              >★</button>
            ))}
            <span className="rv-label">{LABELS[shown]}</span>
          </div>

          <label className="fld">
            <span>ความคิดเห็น (ไม่บังคับ)</span>
            <textarea
              rows={4} maxLength={1000} value={comment} onChange={(e) => setComment(e.target.value)}
              placeholder="เล่าให้เราฟังได้เลยครับ เช่น ห้องพัก การบริการ รถรับส่ง หรืออาหาร"
            />
          </label>
          <small className="rv-count">{comment.length}/1000</small>

          {err && <p className="ad-err">{err}</p>}
          <button className="btn fill" disabled={busy}>{busy ? '…' : 'ส่งรีวิว'}</button>
          <button type="button" className="btn ghost" disabled={busy} onClick={onClose}>ไว้ทีหลัง</button>
        </form>
      </div>
    </div>
  );
}
