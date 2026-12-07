import { useState, useEffect } from 'react';
import { supabase } from './supabaseClient';

// ใช้เมื่อยังไม่ได้รัน supabase_editor.sql (ระบบจะเดาคอลัมน์จากข้อมูลแถวแรกแทน)
export const KNOWN = ['car_bookings', 'cars', 'categories', 'chat_logs', 'customers', 'menu_items', 'order_details', 'payments', 'promotions', 'reviews', 'room_bookings', 'room_service_orders', 'room_types', 'rooms', 'staff', 'tour_bookings', 'tour_guides', 'tour_packages'];
export const KNOWN_VIEWS = ['view_all_reviews', 'view_available_rooms', 'view_car_bookings', 'view_room_bookings', 'view_tour_bookings'];
export const LABELS = {
  categories: 'หมวดอาหาร', chat_logs: 'ประวัติแชท', customers: 'ลูกค้า', menu_items: 'เมนูอาหาร', order_details: 'รายละเอียดออเดอร์',
  payments: 'การชำระเงิน', promotions: 'โปรโมชั่น', reviews: 'รีวิว', room_bookings: 'การจองห้อง', room_service_orders: 'ออเดอร์รูมเซอร์วิส',
  room_types: 'ประเภทห้อง', rooms: 'ห้องพัก', staff: 'พนักงาน', tour_bookings: 'การจองทัวร์', tour_guides: 'ไกด์', tour_packages: 'แพ็กเกจทัวร์', car_bookings: 'การจองรถ', cars: 'รถ',
  view_all_reviews: 'รีวิวทั้งหมด', view_available_rooms: 'ห้องว่าง', view_payment_summary: 'สรุปการชำระเงิน', view_room_bookings: 'การจองห้อง',
  view_room_service_details: 'รายละเอียดรูมเซอร์วิส', view_tour_bookings: 'การจองทัวร์',
};

export const kindOf = (t) => /^(smallint|integer|bigint|numeric|decimal|real|double)/.test(t) ? 'number' : /^boolean/.test(t) ? 'bool' : t === 'date' ? 'date' : /^timestamp/.test(t) ? 'datetime' : /^jsonb?$/.test(t) ? 'json' : 'text';
const pad = (n) => String(n).padStart(2, '0');
export const toLocal = (v) => { const d = new Date(v); return isNaN(d) ? '' : `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`; };
export const coerce = (k, v) => { if (v === '' || v == null) return null; if (k === 'number') return Number(v); if (k === 'datetime') return new Date(v).toISOString(); if (k === 'json') return JSON.parse(v); return v; };
export const asText = (k, v) => (v == null ? '' : k === 'datetime' ? toLocal(v) : typeof v === 'object' ? JSON.stringify(v) : String(v));
export const inputType = (k) => ({ number: 'number', date: 'date', datetime: 'datetime-local' }[k] || 'text');
export const inferCols = (row) => Object.entries(row).map(([name, v], i) => ({
  name, nullable: true, has_default: true, generated: false, pk: i === 0,
  type: typeof v === 'number' ? 'numeric' : typeof v === 'boolean' ? 'boolean' : typeof v === 'string' && /^\d{4}-\d\d-\d\dT/.test(v) ? 'timestamp with time zone' : typeof v === 'string' && /^\d{4}-\d\d-\d\d$/.test(v) ? 'date' : v && typeof v === 'object' ? 'jsonb' : 'text',
}));

// โหลดรายชื่อตาราง/view + ชนิดคอลัมน์ (ต้องรัน supabase_editor.sql) ถ้าไม่มีจะ fallback เป็นรายชื่อที่กำหนดไว้
export function useSchema() {
  const [schema, setSchema] = useState(null);
  const [auto, setAuto] = useState(true);
  useEffect(() => {
    supabase.rpc('admin_schema').then(({ data, error }) => {
      if (error || !Array.isArray(data)) {
        setAuto(false);
        setSchema([...KNOWN.map((name) => ({ name, kind: 'table' })), ...KNOWN_VIEWS.map((name) => ({ name, kind: 'view' }))]);
      } else setSchema(data);
    });
  }, []);
  return { schema, auto };
}
