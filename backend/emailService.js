import nodemailer from 'nodemailer';
import dotenv from 'dotenv';

dotenv.config();

const transporter = nodemailer.createTransport({
  service: 'gmail',
  auth: {
    user: process.env.EMAIL_USER,
    pass: process.env.EMAIL_PASS,
  },
});

export async function sendOtpEmail(toEmail, otpCode) {
  const mailOptions = {
    from: `"DEL LUNA HOTEL" <${process.env.EMAIL_USER}>`,
    to: toEmail,
    subject: 'รหัสยืนยันตัวตน (OTP) สำหรับสมัครสมาชิก - DEL LUNA HOTEL',
    html: `
      <div style="font-family: sans-serif; padding: 20px; background: #14171f; color: #fff; border-radius: 8px; border: 1px solid #c5a880;">
        <h2 style="color: #c5a880; margin-top: 0;">DEL LUNA HOTEL</h2>
        <p>รหัส OTP สำหรับยืนยันการสมัครสมาชิกของคุณคือ:</p>
        <h1 style="color: #c5a880; letter-spacing: 4px;">${otpCode}</h1>
        <p>รหัสนี้จะหมดอายุภายใน 10 นาที</p>
      </div>
    `,
  };

  await transporter.sendMail(mailOptions);
}

export async function sendWelcomeEmail(toEmail, customerName) {
  const mailOptions = {
    from: `"DEL LUNA HOTEL" <${process.env.EMAIL_USER}>`,
    to: toEmail,
    subject: 'ยินดีต้อนรับสู่ DEL LUNA HOTEL',
    html: `
      <div style="font-family: sans-serif; padding: 24px; background: #14171f; color: #ffffff; border-radius: 8px; border: 1px solid #c5a880;">
        <h2 style="color: #c5a880; margin-top: 0;">DEL LUNA HOTEL</h2>
        <p>สวัสดีคุณ <strong>${customerName || 'ลูกค้าคนพิเศษ'}</strong>,</p>
        <p>ขอบคุณที่สมัครสมาชิกกับเรา บัญชีของคุณพร้อมใช้งานสำหรับจองห้องพัก จองรถทัวร์ และสั่งอาหาร (รูมเซอร์วิส) แล้ว</p>
        <p style="color: #9ca3af; font-size: 13px; margin-top: 24px;">Beyond Ordinary • ที่ซึ่งทุกรายละเอียดถูกรังสรรค์เพื่อคุณเพียงหนึ่งเดียว</p>
      </div>
    `,
  };

  await transporter.sendMail(mailOptions);
}
