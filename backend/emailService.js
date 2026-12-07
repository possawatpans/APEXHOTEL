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
    from: '"Del Luna Hotel" <' + process.env.EMAIL_USER + '>',
    to: toEmail,
    subject: 'รหัสยืนยันตัวตน (OTP) สำหรับสมัครสมาชิก',
    html: `
      <div style="font-family: sans-serif; padding: 20px; background: #14171f; color: #fff; border-radius: 8px;">
        <h2 style="color: #c5a880;">Del Luna Hotel</h2>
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
    from: `"Del Luna Hotel" <${process.env.EMAIL_USER}>`,
    to: toEmail,
    subject: 'ยินดีต้อนรับสู่ Del Luna Hotel',
    html: `
      <div style="font-family: sans-serif; padding: 24px; background: #14171f; color: #ffffff; border-radius: 8px; border: 1px solid #c5a880;">
        <h2 style="color: #c5a880; margin-top: 0;">Del Luna Hotel</h2>
        <p>สวัสดีคุณ <strong>${customerName || 'ลูกค้าคนพิเศษ'}</strong>,</p>
        <p>ขอบคุณที่สมัครสมาชิกกับเรา บัญชีของคุณพร้อมใช้งานสำหรับจองห้องพัก แพ็กเกจทัวร์ และบริการรถรับส่งแล้ว</p>
        <p style="color: #9ca3af; font-size: 13px; margin-top: 24px;">Beyond Ordinary • Bangkok</p>
      </div>
    `,
  };

  await transporter.sendMail(mailOptions);
}

const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const thDate = (d) => new Date(`${String(d).slice(0, 10)}T00:00:00Z`).toLocaleDateString('th-TH', { dateStyle: 'long', timeZone: 'UTC' });

export async function sendBookingConfirmationEmail(toEmail, b) {
  const row = (k, v) => `<tr><td style="padding:8px 0;color:#9ca3af;">${k}</td><td style="padding:8px 0;text-align:right;">${v}</td></tr>`;
  const mailOptions = {
    from: `"Del Luna Hotel" <${process.env.EMAIL_USER}>`,
    to: toEmail,
    subject: `ยืนยันการจองห้องพัก #${b.booking_id} — Del Luna Hotel`,
    html: `
      <div style="font-family: sans-serif; padding: 24px; background: #14171f; color: #ffffff; border-radius: 8px; border: 1px solid #c5a880; max-width: 520px;">
        <h2 style="color: #c5a880; margin-top: 0;">Del Luna Hotel</h2>
        <p>สวัสดีคุณ <strong>${esc(b.name)}</strong>, การจองห้องพักของคุณได้รับการยืนยันแล้ว</p>
        <table style="width:100%; border-collapse:collapse; border-top:1px solid #c5a880; border-bottom:1px solid #c5a880; margin:16px 0;">
          ${row('หมายเลขการจอง', '#' + esc(b.booking_id))}
          ${row('ประเภทห้อง', esc(b.room_type))}
          ${row('ห้อง', esc(b.room_number))}
          ${row('เช็คอิน', esc(thDate(b.check_in)))}
          ${row('เช็คเอาท์', esc(thDate(b.check_out)))}
          ${row('จำนวนคืน', esc(b.nights) + ' คืน')}
          ${row('ยอดรวม', '<strong style="color:#c5a880;">฿' + Number(b.total || 0).toLocaleString() + '</strong>')}
        </table>
        <p style="color: #9ca3af; font-size: 13px; margin-top: 24px;">Beyond Ordinary • Bangkok</p>
      </div>
    `,
  };
  await transporter.sendMail(mailOptions);
}
