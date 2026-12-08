import { useState, useEffect, useCallback } from 'react';
import { supabase } from './supabaseClient';

// ตรวจว่าผู้ใช้ "จองห้อง + ชำระเงินมัดจำแล้ว" หรือยัง
// ผ่านเมื่อมีการจองห้องที่ไม่ถูกยกเลิก และรายการค่าห้องในบิลถูกชำระแล้ว
// unlocked: null = กำลังตรวจสอบ, false = ยังไม่ปลดล็อก, true = ปลดล็อกแล้ว
export function useAccess(session) {
  const [unlocked, setUnlocked] = useState(null);
  const uid = session?.user?.id;

  const refresh = useCallback(async () => {
    if (!uid) { setUnlocked(false); return false; }
    const [main, bill] = await Promise.all([supabase.rpc('get_my_bookings'), supabase.rpc('get_my_bill')]);
    const live = new Set((main.data?.rooms || [])
      .filter((r) => !['cancelled', 'canceled'].includes(String(r.status || '').toLowerCase()))
      .map((r) => String(r.booking_id)));
    const ok = (bill.data?.items || []).some((i) => i.item_type === 'room' && i.paid && live.has(String(i.item_id)));
    setUnlocked(ok);
    return ok;
  }, [uid]);

  useEffect(() => {
    if (session === undefined) return;
    refresh();
  }, [session, refresh]);

  return { unlocked: session === undefined ? null : uid ? unlocked : false, refresh };
}
