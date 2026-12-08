import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import { chatWithHotelAI } from './aiService.js';
import { sendOtpEmail, sendWelcomeEmail, sendBookingConfirmationEmail } from './emailService.js';
import { createClient } from '@supabase/supabase-js';
import { supabase } from './db.js';
import { askAdminAI } from './adminAI.js';

dotenv.config();

const app = express();
app.use(cors());
app.use(express.json());

// ตรวจตัวตนจาก Bearer token (ไม่เชื่ออีเมลที่ client ส่งมาในเนื้อหา เพราะใครก็ปลอมได้)
async function verifyUser(req) {
  const token = (req.headers.authorization || '').replace(/^Bearer\s+/i, '');
  if (!token || !supabase) return { email: 'guest', isAdmin: false, token: '' };
  const { data } = await supabase.auth.getUser(token);
  const email = data?.user?.email;
  if (!email) return { email: 'guest', isAdmin: false, token: '' };
  const db = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_KEY, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false },
  });
  const { data: ok } = await db.rpc('is_admin'); // ฟังก์ชันจาก supabase_setup.sql (เช็คอีเมลใน admin_emails)
  return { email, isAdmin: ok === true, token };
}

app.get('/', (req, res) => {
  res.send('Del Luna Hotel Backend API is running!');
});

// 1. ระบบแชท AI แยกสิทธิ์ Admin / ลูกค้าทั่วไป + รองรับการจองห้องจริงพร้อมส่งอีเมล
app.post('/api/chat', async (req, res) => {
  try {
    const { message, history } = req.body;
    if (!message) return res.status(400).json({ error: 'กรุณาระบุข้อความ' });

    const who = await verifyUser(req);
    const { reply, generatedSql } = await chatWithHotelAI(
      message,
      Array.isArray(history) ? history : [],
      who.email,
      who.isAdmin,
      who.token
    );

    if (supabase) {
      const { error } = await supabase.from('chat_logs').insert({
        user_email: who.email,
        question: message,
        generated_sql: generatedSql,
        ai_answer: reply,
      });
      if (error) console.error('chat_logs insert failed:', error.message);
    }

    res.json({ success: true, reply, generatedSql });
  } catch (err) {
    console.error('/api/chat error:', err);
    res.status(500).json({ error: err.message });
  }
});

// 2. ส่งรหัส OTP ยืนยันอีเมลตอนสมัครสมาชิก
app.post('/api/send-otp', async (req, res) => {
  try {
    const { email, otpCode } = req.body;
    if (!email || !otpCode) {
      return res.status(400).json({ error: 'กรุณาระบุ email และ otpCode' });
    }
    await sendOtpEmail(email, otpCode);
    res.json({ success: true, message: 'ส่งรหัส OTP สำเร็จ' });
  } catch (err) {
    console.error('/api/send-otp error:', err);
    res.status(500).json({ error: 'ส่งอีเมลไม่สำเร็จ: ' + err.message });
  }
});

// 3. ส่งอีเมลต้อนรับหลังสร้างบัญชีเสร็จ
app.post('/api/send-welcome', async (req, res) => {
  try {
    const { email, name } = req.body;
    if (!email) {
      return res.status(400).json({ error: 'กรุณาระบุ email' });
    }
    await sendWelcomeEmail(email, name);
    res.json({ success: true, message: 'ส่งอีเมลต้อนรับสำเร็จ' });
  } catch (err) {
    console.error('/api/send-welcome error:', err);
    res.status(500).json({ error: 'ส่งอีเมลไม่สำเร็จ: ' + err.message });
  }
});

// 4. ส่งอีเมลยืนยันการจองห้อง — อ่านรายละเอียดจากฐานข้อมูลด้วยสิทธิ์ของผู้จองเอง (ไม่เชื่ออีเมลที่ client ส่งมา)
app.post('/api/send-booking-confirmation', async (req, res) => {
  try {
    const token = (req.headers.authorization || '').replace(/^Bearer\s+/i, '');
    const { booking_id } = req.body;
    if (!token || !booking_id) return res.status(400).json({ error: 'ข้อมูลไม่ครบ' });
    const db = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_KEY, {
      global: { headers: { Authorization: `Bearer ${token}` } },
      auth: { persistSession: false },
    });
    const { data, error } = await db.rpc('get_my_booking', { p_booking_id: booking_id });
    if (error) return res.status(500).json({ error: error.message });
    if (!data) return res.status(404).json({ error: 'ไม่พบการจองนี้ หรือไม่ใช่การจองของคุณ' });
    await sendBookingConfirmationEmail(data.email, data);
    res.json({ success: true, sentTo: data.email });
  } catch (err) {
    console.error('/api/send-booking-confirmation error:', err);
    res.status(500).json({ error: 'ส่งอีเมลไม่สำเร็จ: ' + err.message });
  }
});

// AI ผู้ช่วยข้อมูลในหน้า /admin (แท็บที่ 3) — ต้องแนบ Bearer token ของแอดมิน
app.post('/api/admin/ask', async (req, res) => {
  try {
    const token = (req.headers.authorization || '').replace(/^Bearer\s+/i, '');
    const { question } = req.body;
    if (!token || !question) return res.status(400).json({ error: 'ข้อมูลไม่ครบ' });
    res.json(await askAdminAI(token, question));
  } catch (err) {
    res.status(err.status || 500).json({ error: err.message });
  }
});

const PORT = process.env.PORT || 5000;
if (process.env.NODE_ENV !== 'production') {
  app.listen(PORT, () => console.log(`Server running on port ${PORT}`));
}

export default app;
