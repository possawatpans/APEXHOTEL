import { GoogleGenAI } from '@google/genai';
import { createClient } from '@supabase/supabase-js';
import { supabase } from './db.js';
import { sendBookingConfirmationEmail } from './emailService.js';
import dotenv from 'dotenv';

dotenv.config();

const ai = process.env.GEMINI_API_KEY
  ? new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY })
  : null;

// ฟังก์ชันช่วยจองห้องลง Supabase และส่งอีเมลยืนยันจริง (รองรับ RLS และสร้างโปรไฟล์ลูกค้าอัตโนมัติ)
async function executeChatRoomBooking({ userEmail, userToken, roomTypeName, checkIn, checkOut, guestName }) {
  if (!supabase) return { ok: false, reason: 'ไม่พบการเชื่อมต่อฐานข้อมูล' };
  if (!userEmail || userEmail === 'guest') {
    return { ok: false, reason: 'กรุณาเข้าสู่ระบบ (Login) ก่อนทำการจองห้องพักผ่านแชทนะครับ' };
  }

  // ใช้ client ที่แนบ Token ของผู้ใช้ เพื่อผ่านสิทธิ์ RLS
  const db = userToken
    ? createClient(process.env.SUPABASE_URL, process.env.SUPABASE_KEY, {
        global: { headers: { Authorization: `Bearer ${userToken}` } },
        auth: { persistSession: false },
      })
    : supabase;

  // 1. ค้นหาลูกค้าในตาราง customers (ไม่สนตัวพิมพ์เล็ก-ใหญ่)
  let { data: customer } = await db
    .from('customers')
    .select('customer_id, name, email')
    .ilike('email', userEmail.trim())
    .limit(1)
    .maybeSingle();

  // หากล็อกอินผ่าน Supabase Auth แล้ว แต่ยังไม่มีแถวในตาราง customers ให้สร้างให้อัตโนมัติ
  if (!customer) {
    const fallbackName = (guestName && guestName.trim()) || userEmail.split('@')[0];
    const { data: newCust, error: createErr } = await db
      .from('customers')
      .insert({
        name: fallbackName,
        email: userEmail.trim(),
        phone: '-',
        password: 'oauth_or_otp_user',
      })
      .select('customer_id, name, email')
      .single();

    if (createErr || !newCust) {
      return {
        ok: false,
        reason: `ไม่สามารถสร้างข้อมูลโปรไฟล์ลูกค้าได้: ${createErr?.message || 'กรุณาตรวจสอบสิทธิ์ RLS'}`,
      };
    }
    customer = newCust;
  }

  // 2. ค้นหาประเภทห้องพัก (รองรับทั้งชื่อห้องและราคา เช่น "Standard" หรือ "1200")
  let roomTypeQuery = db.from('room_types').select('room_type_id, type_name, price_per_night');
  const numericPrice = Number(String(roomTypeName).replace(/[^0-9.]/g, ''));
  if (numericPrice > 0 && !/[a-zA-Z]/.test(roomTypeName)) {
    roomTypeQuery = roomTypeQuery.eq('price_per_night', numericPrice);
  } else {
    roomTypeQuery = roomTypeQuery.ilike('type_name', `%${roomTypeName.trim()}%`);
  }
  const { data: roomType } = await roomTypeQuery.limit(1).maybeSingle();

  if (!roomType) {
    return {
      ok: false,
      reason: `ไม่พบประเภทห้องพัก "${roomTypeName}" ในระบบครับ (มี Standard, Superior, Deluxe, Family, Suite)`,
    };
  }

  // 3. ตรวจสอบวันที่และคำนวณจำนวนคืน
  const start = new Date(checkIn);
  const end = new Date(checkOut);
  const nights = Math.ceil((end - start) / (1000 * 60 * 60 * 24));
  if (isNaN(nights) || nights <= 0) {
    return { ok: false, reason: 'วันที่เช็กอินและเช็กเอาต์ไม่ถูกต้อง กรุณาระบุวันเช็กเอาต์หลังวันเช็กอินครับ' };
  }

  // 4. หาห้องทั้งหมดในประเภทนี้ และตัดห้องที่ติดจองช่วงวันที่เลือกออก
  const { data: candidateRooms } = await db
    .from('rooms')
    .select('room_id, room_number')
    .eq('room_type_id', roomType.room_type_id);

  if (!candidateRooms || candidateRooms.length === 0) {
    return { ok: false, reason: `ไม่มีห้องพักประเภท ${roomType.type_name} ในระบบครับ` };
  }

  const roomIds = candidateRooms.map((r) => r.room_id);
  const { data: overlapping } = await db
    .from('room_bookings')
    .select('room_id')
    .in('room_id', roomIds)
    .neq('status', 'cancelled')
    .lt('check_in', checkOut)
    .gt('check_out', checkIn);

  const busyIds = new Set((overlapping || []).map((b) => b.room_id));
  const freeRoom = candidateRooms.find((r) => !busyIds.has(r.room_id));

  if (!freeRoom) {
    return {
      ok: false,
      reason: `ขออภัยครับ ห้องประเภท ${roomType.type_name} เต็มทั้งหมดในช่วงวันที่ ${checkIn} ถึง ${checkOut} ครับ`,
    };
  }

  // 5. บันทึกการจองจริงลงตาราง room_bookings
  const totalAmount = Number(roomType.price_per_night) * nights;
  const { data: insertedBooking, error: insertErr } = await db
    .from('room_bookings')
    .insert({
      customer_id: customer.customer_id,
      room_id: freeRoom.room_id,
      check_in: checkIn,
      check_out: checkOut,
      status: 'confirmed',
      total_amount: totalAmount,
    })
    .select('booking_id')
    .single();

  if (insertErr) {
    console.error('Chat booking insert error:', insertErr);
    return { ok: false, reason: `บันทึกข้อมูลไม่สำเร็จ: ${insertErr.message}` };
  }

  // 6. ส่งอีเมลยืนยันการจองเข้า Gmail ทันที
  let emailSent = false;
  try {
    await sendBookingConfirmationEmail(customer.email, {
      booking_id: insertedBooking.booking_id,
      customer_name: customer.name,
      email: customer.email,
      room_number: freeRoom.room_number,
      type_name: roomType.type_name,
      check_in: checkIn,
      check_out: checkOut,
      total_amount: totalAmount,
      status: 'confirmed',
    });
    emailSent = true;
  } catch (mailErr) {
    console.error('Chat booking email error:', mailErr.message);
  }

  return {
    ok: true,
    bookingId: insertedBooking.booking_id,
    roomNumber: freeRoom.room_number,
    roomType: roomType.type_name,
    nights,
    totalAmount,
    emailSent,
    email: customer.email,
  };
}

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
    let cars = [];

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

      const [roomsRes, toursRes, carsRes] = await Promise.all([
        supabase.from('room_types').select('type_name, price_per_night, max_capacity, description'),
        supabase.from('tour_packages').select('package_name, destination, duration_hours, price, max_capacity'),
        supabase.from('cars').select('car_name, category, capacity, price_per_day, status').in('status', ['available', 'booked']),
      ]);
      roomTypes = roomsRes.data || [];
      tourPackages = toursRes.data || [];
      cars = carsRes.data || [];
    }

    const modelName = process.env.LLM_MODEL || 'gemini-3.5-flash-lite';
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

    const roleInstruction = isAdmin
      ? `สถานะผู้ใช้: ผู้ดูแลระบบ (ADMIN - ${userEmail}) สามารถดูสถิติ รายได้ และข้อมูลภายในทั้งหมดได้
${sqlResultContext}`
      : `สถานะผู้ใช้: ลูกค้าทั่วไป (${userEmail})
กฎความปลอดภัยสำคัญ: ห้ามเปิดเผยข้อมูลรายได้รวม ยอดขาย สถิติภายใน รายชื่อลูกค้าคนอื่น หรือข้อมูลพนักงานเด็ดขาด หากถูกถามเรื่องเหล่านี้ให้ปฏิเสธอย่างสุภาพว่า "ขออภัยเป็นอย่างสูงครับ ข้อมูลสถิติและข้อมูลภายในสงวนสิทธิ์เฉพาะผู้ดูแลระบบเท่านั้น หากต้องการสอบถามข้อมูลห้องพัก รถ หรือทัวร์ ยินดีให้ความช่วยเหลือครับ"`;

    const systemInstruction = `คุณคือผู้ช่วย AI ประจำโรงแรม Del Luna Hotel (วันนี้คือปี 2026)
สไตล์การตอบ (สำคัญมาก):
- ใช้ภาษาไทยที่สุภาพ อ่อนโยน และให้เกียรติผู้ใช้เสมอ ลงท้ายประโยคด้วย "ครับ" หรือ "นะครับ" อย่างเหมาะสม
- ใช้คำสุภาพ เช่น "ยินดีครับ", "ขออนุญาต", "ขออภัยครับ", "รบกวนแจ้ง...", "หากสะดวก..." และเรียกผู้ใช้ว่า "คุณลูกค้า" หรือ "ท่าน" เมื่อเหมาะสม
- ห้ามใช้คำพูดห้วน ๆ คำแสลง คำหยาบ หรือน้ำเสียงตัดบท แม้ผู้ใช้จะพิมพ์สั้นหรือพูดไม่สุภาพ
- ตอบให้กระชับ ชัดเจน เป็นธรรมชาติ ไม่ยืดเยื้อ
- ห้ามกล่าวทักทายซ้ำซาก เช่น "สวัสดีครับ", "ยินดีต้อนรับสู่ Del Luna" ยกเว้นข้อความแรกสุด
- หากไม่มีข้อมูลหรือไม่แน่ใจ ให้ขออภัยอย่างสุภาพและแนะนำให้ติดต่อเจ้าหน้าที่โรงแรม ห้ามเดาข้อมูลเอง

บริการของโรงแรมที่มีจริง (ห้ามตอบว่าไม่มีบริการเหล่านี้):
- ห้องพัก: จองผ่านแชทนี้ได้ หรือที่หน้าเว็บส่วน "จองห้อง"
- บริการจองรถ (รถหรูพร้อมคนขับส่วนตัว รับ-ส่งทั่วกรุงเทพฯ): มีให้บริการครับ จองได้ที่หน้าเว็บส่วน "จองรถ" โดยเลือกรถ วันที่รับรถ จำนวนวัน และจุดรับรถ
- แพ็กเกจทัวร์: จองได้ที่หน้าเว็บส่วน "จองทัวร์"
- สั่งอาหารถึงห้อง: สั่งได้ที่หน้า "สั่งอาหาร"
- เงื่อนไข: บริการจองรถ จองทัวร์ และสั่งอาหาร จะเปิดให้ใช้งานหลังจากลูกค้าจองห้องพักและชำระเงินแล้ว หากลูกค้ายังไม่ได้จองห้อง ให้แจ้งเงื่อนไขนี้อย่างสุภาพ
- การจองรถ จองทัวร์ และสั่งอาหาร ยังไม่สามารถทำผ่านแชทได้ ให้แนะนำลูกค้าไปทำรายการที่หน้าเว็บ ห้ามยืนยันว่าจองรถให้สำเร็จเอง

กฎสำคัญสำหรับการจองห้องพักผ่านแชท:
  1. ห้ามตอบยืนยันว่าบันทึกการจองสำเร็จด้วยตัวเองเด็ดขาด จนกว่าระบบหลังบ้านจะประมวลผล
  2. หากลูกค้าต้องการจองห้องพัก ให้ถามข้อมูลให้ครบ 3 อย่าง ได้แก่ (1) ประเภทห้องพัก (Standard, Superior, Deluxe, Family, Suite) หรือราคาต่อคืน (2) วันเช็กอิน (YYYY-MM-DD) และ (3) วันเช็กเอาต์ (YYYY-MM-DD) โดยถามอย่างสุภาพ เช่น "รบกวนแจ้งวันเช็กอินด้วยนะครับ"
  3. เมื่อลูกค้าแจ้งครบทั้ง 3 อย่างแล้ว ให้พิมพ์บรรทัดสุดท้ายต่อท้ายข้อความสั้นๆ ว่า:
     [BOOKING_INTENT:{"roomType":"ชื่อประเภทห้องหรือราคา","checkIn":"YYYY-MM-DD","checkOut":"YYYY-MM-DD","guestName":"ชื่อผู้จองถ้ามี"}]
${roleInstruction}

ข้อมูลบริการสาธารณะของโรงแรม:
- ห้องพัก: ${JSON.stringify(roomTypes)}
- แพ็กเกจทัวร์: ${JSON.stringify(tourPackages)}
- รถให้เช่าพร้อมคนขับ (ราคาต่อวัน, status 'booked' คือมีการจองบางช่วง ควรเช็กวันว่างที่หน้าเว็บ): ${JSON.stringify(cars)}`;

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
    let finalReply = result.text || '';

    // ตรวจจับแท็ก [BOOKING_INTENT:{...}] เพื่อบันทึกลง Supabase และส่งเมลจริง
    const match = finalReply.match(/\[BOOKING_INTENT:(\{.*?\})\]/s);
    if (match) {
      finalReply = finalReply.replace(match[0], '').trim();
      try {
        const intent = JSON.parse(match[1]);
        const bookingRes = await executeChatRoomBooking({
          userEmail,
          userToken,
          roomTypeName: intent.roomType,
          checkIn: intent.checkIn,
          checkOut: intent.checkOut,
          guestName: intent.guestName,
        });

        if (bookingRes.ok) {
          generatedSql = `INSERT INTO room_bookings (room_id, check_in, check_out, total_amount) -- Booking #${bookingRes.bookingId}`;
          finalReply =
            `ดำเนินการจองห้องพักให้เรียบร้อยแล้วครับ!\n` +
            `• รหัสการจอง: #${bookingRes.bookingId}\n` +
            `• ประเภทห้อง: ${bookingRes.roomType} (ห้อง ${bookingRes.roomNumber})\n` +
            `• เข้าพัก: ${intent.checkIn} ถึง ${intent.checkOut} (${bookingRes.nights} คืน)\n` +
            `• ยอดรวมทั้งสิ้น: ${bookingRes.totalAmount.toLocaleString()} บาท\n` +
            (bookingRes.emailSent
              ? `• ส่งใบยืนยันการจองไปยังอีเมล ${bookingRes.email} เรียบร้อยแล้วครับ`
              : `• บันทึกข้อมูลลงระบบเรียบร้อยแล้ว (ตรวจสอบได้ที่หน้าโปรไฟล์ครับ)`);
        } else {
          finalReply = bookingRes.reason;
        }
      } catch (parseErr) {
        console.error('Booking intent parse error:', parseErr);
      }
    }

    return { reply: finalReply, generatedSql };
  } catch (error) {
    console.error('AI Service Error:', error);
    return { reply: 'ขออภัยครับ ขณะนี้ระบบ AI ไม่สามารถประมวลผลได้ กรุณาลองใหม่อีกครั้ง', generatedSql: null };
  }
}
