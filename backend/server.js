import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import { chatWithHotelAI } from './aiService.js';
import { sendOtpEmail } from './emailService.js';
import { supabase } from './db.js';

dotenv.config();

const app = express();
app.use(cors());
app.use(express.json());

// เก็บ OTP ชั่วคราวในหน่วยความจำเซิร์ฟเวอร์
const otpStorage = {};

// API ส่ง OTP
app.post('/api/send-otp', async (req, res) => {
  try {
    const { email } = req.body;
    if (!email) {
      return res.status(400).json({ success: false, message: 'กรุณากรอกอีเมล' });
    }

    // สุ่มรหัส OTP 6 หลัก
    const otpCode = Math.floor(100000 + Math.random() * 900000).toString();
    
    // บันทึก OTP ผูกกับอีเมล (หมดอายุใน 10 นาที)
    otpStorage[email] = {
      code: otpCode,
      expiresAt: Date.now() + 10 * 60 * 1000
    };

    // ส่งอีเมล (หากยังไม่ได้ตั้งค่า Gmail จริง ระบบจะพิมพ์ OTP ออกทาง console ของ backend แทน)
    try {
      await sendOtpEmail(email, otpCode);
    } catch (mailError) {
      console.log('=== DEV MODE: OTP CODE FOR', email, 'IS:', otpCode, '===');
    }

    res.json({ success: true, message: 'ส่งรหัส OTP เรียบร้อยแล้ว' });
  } catch (error) {
    console.error('Send OTP Error:', error);
    res.status(500).json({ success: false, message: 'ไม่สามารถส่ง OTP ได้' });
  }
});

// API ยืนยัน OTP และสมัครสมาชิก
app.post('/api/verify-and-register', async (req, res) => {
  try {
    const { email, password, otp } = req.body;
    
    const record = otpStorage[email];
    if (!record) {
      return res.status(400).json({ success: false, message: 'ยังไม่ได้ขอรหัส OTP หรือรหัสหมดอายุ' });
    }

    if (Date.now() > record.expiresAt) {
      delete otpStorage[email];
      return res.status(400).json({ success: false, message: 'รหัส OTP หมดอายุแล้ว' });
    }

    if (record.code !== otp) {
      return res.status(400).json({ success: false, message: 'รหัส OTP ไม่ถูกต้อง' });
    }

    // บันทึกลง Supabase
    if (supabase) {
      const { data, error } = await supabase.from('users').insert([{ email, password }]);
      if (error) {
        return res.status(400).json({ success: false, message: error.message });
      }
    }

    delete otpStorage[email];
    res.json({ success: true, message: 'สมัครสมาชิกสำเร็จ' });
  } catch (error) {
    console.error('Register Error:', error);
    res.status(500).json({ success: false, message: 'เกิดข้อผิดพลาดในการสมัครสมาชิก' });
  }
});

// API แชท AI
app.post('/api/chat', async (req, res) => {
  const { message, history } = req.body;
  const reply = await chatWithHotelAI(message, history || []);
  res.json({ reply });
});

const PORT = process.env.PORT || 5000;
app.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
});