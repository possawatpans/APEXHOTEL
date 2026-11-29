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
    from: '"APEX Hotel & Resort" <' + process.env.EMAIL_USER + '>',
    to: toEmail,
    subject: 'รหัสยืนยันตัวตน (OTP) สำหรับสมัครสมาชิก',
    html: `
      <div style="font-family: sans-serif; padding: 20px; background: #14171f; color: #fff; border-radius: 8px;">
        <h2 style="color: #c5a880;">APEX Hotel & Resort</h2>
        <p>รหัส OTP สำหรับยืนยันการสมัครสมาชิกของคุณคือ:</p>
        <h1 style="color: #c5a880; letter-spacing: 4px;">${otpCode}</h1>
        <p>รหัสนี้จะหมดอายุภายใน 10 นาที</p>
      </div>
    `,
  };

  await transporter.sendMail(mailOptions);
}