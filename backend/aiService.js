import { GoogleGenAI } from '@google/genai';
import { createClient } from '@supabase/supabase-js';
import { supabase } from './db.js';
import { sendBookingConfirmationEmail } from './emailService.js';
import dotenv from 'dotenv';

dotenv.config();

const ai = process.env.GEMINI_API_KEY
  ? new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY })
  : null;

export async function chatWithHotelAI(
  userPrompt,
  history = [],
  userEmail = 'guest',
  verifiedAdmin = null,
  userToken = ''
) {
  try {
    if (!ai) {
      return { reply: 'ขออภัยครับ ระบบ AI ยังไม่ได้ตั้งค่า กรุณาติดต่อผู้ดูแลระบบ', generatedSql: null };
    }

    let isAdmin = false;
    let roomTypes = [];
    let tourPackages = [];

    if (supabase) {
      if (verifiedAdmin !== null) isAdmin = verifiedAdmin === true;
      else if (userEmail && userEmail !== 'guest') {
        const { data: adminData } = await supabase
          .from('admin_emails')
          .select('email')
          .eq('email', userEmail)
          .maybeSingle();
        if (adminData) isAdmin = true;
      }

      const [roomsRes, toursRes] = await Promise.all([
        supabase.from('room_types').select('*'),
        supabase.from('tour_packages').select('package_name, destination, duration_hours, price, max_capacity'),
      ]);
      roomTypes = roomsRes.data || [];
      tourPackages = toursRes.data || [];
    }

    const modelName = process.env.LLM_MODEL || 'gemini-2.5-flash';
    let generatedSql = null;
    let sqlResultContext = '';

    // หากเป็น Admin ให้สร้าง SQL วิเคราะห์ข้อมูลผ่าน exec_read_only_sql
    if (isAdmin) {
      const sqlGenPrompt = `คุณคือผู้เชี่ยวชาญ PostgreSQL ของโรงแรม Del Luna Hotel
จากคำถามของผู้ดูแลระบบ: "${userPrompt}"
ถ้าคำถามนี้ต้องการข้อมูลสถิติ ยอดขาย จำนวนการจอง หรือข้อมูลในฐานข้อมูล ให้สร้างคำสั่ง SELECT SQL 1 คำสั่งเท่านั้น (ห้ามใส่ markdown \`\`\`sql, ห้ามมี ; ปิดท้าย)
ตารางและ Views ที่ใช้ได้: view_room_bookings, view_tour_bookings, view_payment_summary, view_room_service_details, view_car_bookings, view_available_rooms, view_all_reviews, customers, rooms, staff
ถ้าเป็นคำถามพูดคุยทั่วไปที่ไม่ต้องค้นฐานข้อมูล ให้ตอบว่า NONE`;

      const sqlResponse = await ai.models.generateContent({
        model: modelName,
        contents: sqlGenPrompt,
      });

      const candidateSql = sqlResponse.text.trim().replace(/```sql|```|;/g, '').trim();

      if (candidateSql.toUpperCase() !== 'NONE' && candidateSql.toLowerCase().startsWith('select')) {
        generatedSql = candidateSql;
        const { data: queryData, error: rpcError } = await supabase.rpc('exec_read_only_sql', {
          query_text: generatedSql,
        });

        if (rpcError) {
          sqlResultContext = `\n[เกิดข้อผิดพลาดในการรัน SQL: ${rpcError.message}]`;
        } else {
          sqlResultContext = `\n[ผลลัพธ์จากฐานข้อมูลจริง (JSON): ${JSON.stringify(queryData)}]`;
        }
      }
    }

    const todayStr = new Date().toISOString().slice(0, 10);
    const normalizedRooms = roomTypes.map((r) => ({
      room_type_id: r.room_type_id ?? r.id,
      name: r.name ?? r.type_name ?? r.room_type_name,
      price_per_night: r.price_per_night ?? r.price,
      max_capacity: r.max_capacity ?? r.capacity,
      description: r.description,
    }));

    const roleInstruction = isAdmin
      ? `สถานะผู้ใช้: ผู้ดูแลระบบ (ADMIN - ${userEmail}) สามารถดูสถิติ รายได้ และข้อมูลภายในทั้งหมดได้
${sqlResultContext}`
      : `สถานะผู้ใช้: ลูกค้า (${userEmail})
กฎความปลอดภัยสำคัญ: ห้ามเปิดเผยข้อมูลรายได้รวม ยอดขาย สถิติภายใน รายชื่อลูกค้าคนอื่น หรือข้อมูลพนักงานเด็ดขาด หากถูกถามเรื่องเหล่านี้ให้ปฏิเสธอย่างสุภาพว่า "ขออภัยครับ ข้อมูลสถิติและข้อมูลภายในสงวนสิทธิ์เฉพาะผู้ดูแลระบบเท่านั้น"`;

    const systemInstruction = `คุณคือผู้ช่วย AI ประจำโรงแรม Del Luna Hotel (วันที่ปัจจุบัน: ${todayStr})
- พูดคุยตอบคำถามเป็นกันเอง สั้นกระชับ และเป็นธรรมชาติ
- ห้ามพูดคำว่า "สวัสดีค่ะ", "ยินดีต้อนรับสู่ Del Luna" ซ้ำซาก ยกเว้นข้อความแรกสุด
${roleInstruction}

ข้อมูลบริการสาธารณะของโรงแรม:
- ห้องพัก: ${JSON.stringify(normalizedRooms)}
- แพ็กเกจทัวร์: ${JSON.stringify(tourPackages)}

ความสามารถพิเศษ: จองห้องพักผ่านแชท
- หากลูกค้าต้องการจองห้องพัก ให้สอบถามข้อมูลให้ครบ 5 อย่าง ได้แก่: 1) ประเภทห้องพัก 2) วันเช็คอิน (YYYY-MM-DD) 3) วันเช็คเอาท์ (YYYY-MM-DD) 4) ชื่อผู้เข้าพัก 5) เบอร์โทรศัพท์
- หากลูกค้ายังไม่ได้เข้าสู่ระบบ (สถานะผู้ใช้คือ guest) ให้แจ้งลูกค้าว่า "กรุณาเข้าสู่ระบบ (Log in) ก่อนทำการจองห้องพักผ่านแชทครับ"
- เมื่อลูกค้าเข้าสู่ระบบแล้วและแจ้งข้อมูลครบทั้ง 5 อย่าง (และยืนยันการจองแล้ว) ให้ตอบกลับเป็น JSON บรรทัดเดียวรูปแบบนี้เท่านั้น (ห้ามมีข้อความอื่นปน):
{"action":"BOOK_ROOM","room_type_id":1,"room_name":"ชื่อห้อง","check_in":"YYYY-MM-DD","check_out":"YYYY-MM-DD","guest_name":"ชื่อผู้เข้าพัก","phone":"เบอร์โทร"}`;

    let formattedHistory = (Array.isArray(history) ? history : [])
      .filter((m) => m && typeof m.content === 'string' && m.content.trim())
      .map((m) => ({
        role: m.role === 'user' ? 'user' : 'model',
        parts: [{ text: m.content }],
      }))
      .slice(-20);

    while (formattedHistory.length && formattedHistory[0].role !== 'user') {
      formattedHistory.shift();
    }

    const chat = ai.chats.create({
      model: modelName,
      config: { systemInstruction },
      history: formattedHistory,
    });

    const result = await chat.sendMessage({ message: userPrompt });
    const rawReply = result.text.trim();

    // ตรวจจับคำสั่งจองห้องพักจาก AI
    const jsonMatch = rawReply.match(/\{[\s\S]*"action"\s*:\s*"BOOK_ROOM"[\s\S]*\}/);
    if (jsonMatch) {
      if (!userToken || userEmail === 'guest') {
        return {
          reply: 'กรุณาเข้าสู่ระบบก่อนทำการจองห้องพักผ่านแชทครับ',
          generatedSql,
        };
      }

      try {
        const cmd = JSON.parse(jsonMatch[0]);
        const userDb = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_KEY, {
          global: { headers: { Authorization: `Bearer ${userToken}` } },
          auth: { persistSession: false },
        });

        const { data: bookData, error: bookErr } = await userDb.rpc('reserve_room', {
          p_room_type_id: Number(cmd.room_type_id),
          p_check_in: cmd.check_in,
          p_check_out: cmd.check_out,
          p_name: cmd.guest_name,
          p_phone: cmd.phone,
        });

        if (bookErr) {
          return {
            reply: `ขออภัยครับ ไม่สามารถจองห้องได้ (${bookErr.message}) กรุณาลองเลือกวันที่หรือประเภทห้องใหม่อีกครั้งครับ`,
            generatedSql,
          };
        }

        let mailNote = '';
        try {
          await sendBookingConfirmationEmail(userEmail, {
            booking_id: bookData.booking_id,
            guest_name: cmd.guest_name,
            room_name: cmd.room_name,
            room_number: bookData.room_number,
            check_in: cmd.check_in,
            check_out: cmd.check_out,
            nights: bookData.nights,
            total: bookData.total,
          });
          mailNote = `\nระบบได้ส่งอีเมลยืนยันการจองไปที่ ${userEmail} เรียบร้อยแล้วครับ`;
        } catch {
          mailNote = '\n(บันทึกการจองลงระบบแล้ว แต่ไม่สามารถส่งอีเมลยืนยันได้ในขณะนี้)';
        }

        return {
          reply: `จองห้องพักสำเร็จเรียบร้อยแล้วครับ!\n• หมายเลขการจอง: #${bookData.booking_id}\n• ห้องพัก: ${cmd.room_name} (ห้อง ${bookData.room_number})\n• เช็คอิน: ${cmd.check_in} ถึง ${cmd.check_out} (${bookData.nights} คืน)\n• ยอดรวม: ฿${Number(bookData.total || 0).toLocaleString()}${mailNote}`,
          generatedSql,
        };
      } catch (parseErr) {
        console.error('AI Booking Error:', parseErr);
        return {
          reply: 'ขออภัยครับ เกิดข้อผิดพลาดในการประมวลผลข้อมูลการจอง กรุณาลองใหม่อีกครั้งครับ',
          generatedSql,
        };
      }
    }

    return { reply: rawReply, generatedSql };
  } catch (error) {
    console.error('AI Service Error:', error?.status || error?.code || '', error?.message || error);
    const raw = `${error?.status ?? ''} ${error?.message ?? ''}`;
    if (/429|RESOURCE_EXHAUSTED|quota/i.test(raw)) {
      return { reply: 'ขออภัยครับ โควตาการใช้งาน AI วันนี้เต็มแล้ว กรุณาลองใหม่ภายหลัง', generatedSql: null };
    }
    if (/503|UNAVAILABLE|overloaded/i.test(raw)) {
      return { reply: 'ขออภัยครับ ระบบ AI กำลังมีผู้ใช้งานจำนวนมาก กรุณาลองใหม่ในอีกสักครู่', generatedSql: null };
    }
    return { reply: 'ขออภัยครับ ขณะนี้ระบบ AI ไม่สามารถประมวลผลได้ กรุณาลองใหม่อีกครั้ง', generatedSql: null };
  }
}
