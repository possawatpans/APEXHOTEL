import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import { chatWithHotelAI } from './aiService.js';
import { sendOtpEmail, sendWelcomeEmail } from './emailService.js';
import { supabase } from './db.js';

dotenv.config();

const app = express();
app.use(cors());
app.use(express.json());

app.get('/', (req, res) => {
  res.send('APEX Hotel Backend API is running!');
});

// 1. ระบบแชท AI แยกสิทธิ์ Admin / ลูกค้าทั่วไป
app.post('/api/chat', async (req, res) => {
  try {
    const { message, userEmail, history } = req.body;
    if (!message) return res.status(400).json({ error: 'กรุณาระบุข้อความ' });

    const { reply, generatedSql } = await chatWithHotelAI(
      message,
      Array.isArray(history) ? history : [],
      userEmail || 'guest'
    );

    if (supabase) {
      const { error } = await supabase.from('chat_logs').insert({
        user_email: userEmail || 'guest',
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

const PORT = process.env.PORT || 5000;
if (process.env.NODE_ENV !== 'production') {
  app.listen(PORT, () => console.log(`Server running on port ${PORT}`));
}

export default app;
