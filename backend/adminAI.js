import { GoogleGenAI } from '@google/genai';
import { createClient } from '@supabase/supabase-js';
import dotenv from 'dotenv';
dotenv.config();

const ai = process.env.GEMINI_API_KEY ? new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY }) : null;
const MODEL = process.env.LLM_MODEL || 'gemini-3.5-flash-lite';
const BAD = /\b(insert|update|delete|drop|alter|create|grant|revoke|truncate|copy|execute|call|do|vacuum|pg_sleep|set_config)\b/i;
const fail = (status, message) => Object.assign(new Error(message), { status });
const clean = (s = '') => s.replace(/```sql|```/gi, '').trim().replace(/;+\s*$/, '');
const describe = (schema) => schema.filter((t) => t.name !== 'admin_emails')
  .map((t) => `${t.name}(${t.columns.filter((c) => !/password/i.test(c.name)).map((c) => `${c.name} ${c.type}`).join(', ')})`).join('\n');

export async function askAdminAI(token, question) {
  if (!ai) throw fail(500, 'ยังไม่ได้ตั้งค่า GEMINI_API_KEY');
  // ใช้ JWT ของแอดมินที่เรียกเข้ามา เพื่อให้ RLS และ is_admin() ทำงานตามสิทธิ์จริง
  const db = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_KEY, {
    global: { headers: { Authorization: `Bearer ${token}` } }, auth: { persistSession: false },
  });
  const { data: u } = await db.auth.getUser(token);
  const { data: ok } = await db.rpc('is_admin');
  if (!u?.user || ok !== true) throw fail(403, 'เฉพาะแอดมินเท่านั้น');

  const { data: schema, error: e1 } = await db.rpc('admin_schema');
  if (e1) throw fail(500, 'อ่านโครงสร้างตารางไม่ได้ — ต้องรัน supabase_editor.sql');

  const today = new Date().toISOString().slice(0, 10);
  const g1 = await ai.models.generateContent({
    model: MODEL,
    contents: [{ role: 'user', parts: [{ text: `คุณคือผู้ช่วยวิเคราะห์ข้อมูลโรงแรม ตอบด้วยคำสั่ง PostgreSQL SELECT เพียงคำสั่งเดียวเท่านั้น (ห้ามมี ; ห้ามมีคำอธิบาย ห้ามใช้ markdown) จำกัดผลลัพธ์ไม่เกิน 100 แถว\nสกีมา:\n${describe(schema)}\nวันนี้คือ ${today}\nคำถาม: ${question}` }] }],
  });
  const sql = clean(g1.text);
  if (!/^(select|with)\b/i.test(sql) || BAD.test(sql) || sql.includes(';') || sql.includes('--')) throw fail(400, 'AI สร้างคำสั่งที่ไม่ปลอดภัย ลองถามใหม่อีกครั้ง');

  const { data: rows, error: e2 } = await db.rpc('admin_run_sql', { p_sql: sql });
  if (e2) throw fail(400, `รันคำสั่งไม่สำเร็จ: ${e2.message}`);

  const g2 = await ai.models.generateContent({
    model: MODEL,
    contents: [{ role: 'user', parts: [{ text: `คำถามจากผู้ดูแล: ${question}\nผลลัพธ์จากฐานข้อมูล (JSON): ${JSON.stringify(rows).slice(0, 6000)}\nสรุปคำตอบเป็นภาษาไทยสั้น กระชับ ใช้ภาษาสุภาพและลงท้ายด้วย "ครับ" ใช้เฉพาะข้อมูลในผลลัพธ์ ถ้าไม่มีข้อมูลให้แจ้งอย่างสุภาพว่าไม่พบข้อมูลครับ` }] }],
  });
  const answer = g2.text || 'ไม่สามารถสรุปคำตอบได้';

  await db.from('chat_logs').insert({ user_email: u.user.email, question, generated_sql: sql, ai_answer: answer });
  return { sql, rows: (rows || []).slice(0, 50), answer };
}
