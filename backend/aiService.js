import { GoogleGenAI } from '@google/genai';
import { supabase } from './db.js';
import dotenv from 'dotenv';

dotenv.config();

const ai = process.env.GEMINI_API_KEY
  ? new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY })
  : null;

// history = ข้อความก่อนหน้า (ไม่รวมข้อความล่าสุด) รูปแบบ { role: 'user' | 'assistant', content: '...' }
export async function chatWithHotelAI(userPrompt, history = []) {
  try {
    if (!ai) {
      console.error('Missing GEMINI_API_KEY');
      return 'ขออภัยครับ ระบบ AI ยังไม่ได้ตั้งค่า กรุณาติดต่อผู้ดูแลระบบ';
    }

    let roomTypes = [];
    if (supabase) {
      const { data, error } = await supabase.from('room_types').select('*');
      if (error) console.error('Supabase Error:', error.message);
      else roomTypes = data || [];
    }

    const systemInstruction = `คุณคือผู้ช่วย AI ประจำโรงแรม APEX Hotel & Resort 
- พูดคุยตอบคำถามเป็นกันเอง สั้นกระชับ และเป็นธรรมชาติ
- ห้ามพูดคำว่า "สวัสดีค่ะ", "ยินดีต้อนรับสู่ APEX" หรือทักทายซ้ำซากอีกเด็ดขาดในทุกข้อความ ยกเว้นข้อความแรกสุด
- ตอบตามคำถามล่าสุดที่ลูกค้าพิมพ์มาเท่านั้น ห้ามเปลี่ยนเรื่องหรือยัดเยียดข้อมูลห้องพักถ้าไม่ได้ถาม
- ใช้บริบทจากบทสนทนาก่อนหน้าในการตอบเสมอ
ข้อมูลห้องพัก (อ้างอิงเฉพาะเมื่อถามถึง):
${JSON.stringify(roomTypes, null, 2)}`;

    const modelName = process.env.LLM_MODEL || 'gemini-2.5-flash';

    // แปลง history และกรองให้ถูกต้อง
    let formattedHistory = (Array.isArray(history) ? history : [])
      .filter((m) => m && typeof m.content === 'string' && m.content.trim())
      .map((m) => ({
        role: m.role === 'user' ? 'user' : 'model',
        parts: [{ text: m.content }],
      }))
      .slice(-20); // จำกัดแค่ 20 ข้อความล่าสุด

    // Gemini ต้องการให้ history ขึ้นต้นด้วย user
    while (formattedHistory.length && formattedHistory[0].role !== 'user') {
      formattedHistory.shift();
    }

    const chat = ai.chats.create({
      model: modelName,
      config: { systemInstruction },
      history: formattedHistory,
    });

    const result = await chat.sendMessage({ message: userPrompt });
    return result.text;
  } catch (error) {
    console.error('AI Service Error:', error);
    return 'ขออภัยครับ ขณะนี้ระบบ AI ไม่สามารถประมวลผลได้ กรุณาลองใหม่อีกครั้ง';
  }
}