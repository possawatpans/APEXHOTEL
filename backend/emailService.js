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

export async function sendBookingConfirmationEmail(toEmail, booking) {
  const mailOptions = {
    from: `"DEL LUNA HOTEL" <${process.env.EMAIL_USER}>`,
    to: toEmail,
    subject: `ยืนยันการจองห้องพัก #${booking.booking_id} - DEL LUNA HOTEL`,
    html: `
      <div style="font-family: sans-serif; padding: 24px; background: #14171f; color: #ffffff; border-radius: 8px; border: 1px solid #c5a880;">
        <h2 style="color: #c5a880; margin-top: 0;">DEL LUNA HOTEL</h2>
        <p>สวัสดีคุณ <strong>${booking.guest_name || 'ลูกค้าคนพิเศษ'}</strong>,</p>
        <p>การจองห้องพักของคุณได้รับการยืนยันเรียบร้อยแล้ว รายละเอียดดังนี้:</p>
        <div style="background: #1f2430; padding: 16px; border-radius: 6px; margin: 16px 0; border-left: 3px solid #c5a880;">
          <p style="margin: 4px 0;"><strong>หมายเลขการจอง:</strong> #${booking.booking_id}</p>
          <p style="margin: 4px 0;"><strong>ประเภทห้องพัก:</strong> ${booking.room_name || '-'}</p>
          <p style="margin: 4px 0;"><strong>หมายเลขห้อง:</strong> ${booking.room_number || '-'}</p>
          <p style="margin: 4px 0;"><strong>วันเช็คอิน:</strong> ${booking.check_in || '-'}</p>
          <p style="margin: 4px 0;"><strong>วันเช็คเอาท์:</strong> ${booking.check_out || '-'}</p>
          <p style="margin: 4px 0;"><strong>จำนวนคืน:</strong> ${booking.nights || 1} คืน</p>
          <p style="margin: 8px 0 0 0; color: #c5a880; font-size: 16px;"><strong>ยอดชำระรวม: ฿${Number(booking.total || 0).toLocaleString()}</strong></p>
        </div>
        <p style="color: #9ca3af; font-size: 13px; margin-top: 24px;">Beyond Ordinary • ที่ซึ่งทุกรายละเอียดถูกรังสรรค์เพื่อคุณเพียงหนึ่งเดียว</p>
      </div>
    `,
  };

  await transporter.sendMail(mailOptions);
}
