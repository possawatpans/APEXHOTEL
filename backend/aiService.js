import { GoogleGenAI } from '@google/genai';
import { supabase } from './db.js';
import dotenv from 'dotenv';

dotenv.config();

const ai = process.env.GEMINI_API_KEY
  ? new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY })
  : null;

export async function chatWithHotelAI(userPrompt, history = [], userEmail = 'guest', verifiedAdmin = null) {
  try {
    if (!ai) {
      return { reply: 'ขออภัยครับ ระบบ AI ยังไม่ได้ตั้งค่า กรุณาติดต่อผู้ดูแลระบบ', generatedSql: null };
    }

    let isAdmin = false;
    let roomTypes = [];
    let tourPackages = [];

    if (supabase) {
      // 1. สิทธิ์ Admin: ถ้า server ตรวจ token มาแล้ว (verifiedAdmin) ให้เชื่อค่านั้น ไม่เชื่ออีเมลที่ client ส่งมาเอง
      //    (ระบบเดิม: ค้นจากตาราง admin_emails ยังอยู่ ใช้เป็น fallback เมื่อไม่ได้ส่ง verifiedAdmin)
      if (verifiedAdmin !== null) isAdmin = verifiedAdmin === true;
      else if (userEmail && userEmail !== 'guest') {
        const { data: adminData } = await supabase
          .from('admin_emails')
          .select('email')
          .eq('email', userEmail)
          .maybeSingle();
        if (adminData) isAdmin = true;
      }

      // 2. ดึงข้อมูลสาธารณะสำหรับลูกค้าทั่วไป (ห้องพักและแพ็กเกจทัวร์)
      const [roomsRes, toursRes] = await Promise.all([
        supabase.from('room_types').select('type_name, price_per_night, max_capacity, description'),
        supabase.from('tour_packages').select('package_name, destination, duration_hours, price, max_capacity'),
      ]);
      roomTypes = roomsRes.data || [];
      tourPackages = toursRes.data || [];
    }

    const modelName = process.env.LLM_MODEL || 'gemini-2.5-flash';
    let generatedSql = null;
    let sqlResultContext = '';

    // 3. หากเป็น Admin ให้สร้าง SQL วิเคราะห์ข้อมูลผ่าน exec_read_only_sql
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

    // 4. ตั้งค่า System Instruction แยกตามบทบาท
    const roleInstruction = isAdmin
      ? `สถานะผู้ใช้: ผู้ดูแลระบบ (ADMIN - ${userEmail}) สามารถดูสถิติ รายได้ และข้อมูลภายในทั้งหมดได้
${sqlResultContext}`
      : `สถานะผู้ใช้: ลูกค้าทั่วไป (GUEST / CUSTOMER)
กฎความปลอดภัยสำคัญ: ห้ามเปิดเผยข้อมูลรายได้รวม ยอดขาย สถิติภายใน รายชื่อลูกค้าคนอื่น หรือข้อมูลพนักงานเด็ดขาด หากถูกถามเรื่องเหล่านี้ให้ปฏิเสธอย่างสุภาพว่า "ขออภัยครับ ข้อมูลสถิติและข้อมูลภายในสงวนสิทธิ์เฉพาะผู้ดูแลระบบเท่านั้น"`;

    const systemInstruction = `คุณคือผู้ช่วย AI ประจำโรงแรม Del Luna Hotel
- พูดคุยตอบคำถามเป็นกันเอง สั้นกระชับ และเป็นธรรมชาติ
- ห้ามพูดคำว่า "สวัสดีค่ะ", "ยินดีต้อนรับสู่ Del Luna" ซ้ำซาก ยกเว้นข้อความแรกสุด
${roleInstruction}

ข้อมูลบริการสาธารณะของโรงแรม:
- ห้องพัก: ${JSON.stringify(roomTypes)}
- แพ็กเกจทัวร์: ${JSON.stringify(tourPackages)}`;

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
    return { reply: result.text, generatedSql };
  } catch (error) {
    // log สาเหตุจริง (status/ข้อความจาก Gemini) เพื่อดูใน terminal / Vercel logs ว่าโควตาหมด คีย์ผิด หรือโมเดลไม่รองรับ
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
