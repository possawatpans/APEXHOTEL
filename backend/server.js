import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import { chatWithHotelAI } from './aiService.js';
import { supabase } from './db.js';

dotenv.config();

const app = express();
app.use(cors());
app.use(express.json());

// Route หน้าแรกเพื่อยิง Test บน Vercel
app.get('/', (req, res) => {
  res.send('APEX Hotel Backend API is running!');
});

app.post('/api/chat', async (req, res) => {
  try {
    const { message, userEmail, history } = req.body;
    if (!message) return res.status(400).json({ error: 'กรุณาระบุข้อความ' });

    const reply = await chatWithHotelAI(message, Array.isArray(history) ? history : []);

    // บันทึกบทสนทนาลง chat_logs (ต้อง await เพราะบน Vercel ฟังก์ชันจะหยุดทันทีหลังตอบกลับ)
    if (!supabase) {
      console.error('chat_logs skipped: supabase client is null (check SUPABASE_URL / SUPABASE_KEY env)');
    } else {
      const { error } = await supabase.from('chat_logs').insert({
        user_email: userEmail || 'guest',
        question: message,
        ai_answer: reply,
      });
      if (error) console.error('chat_logs insert failed:', error.message);
    }

    res.json({ success: true, reply });
  } catch (err) {
    console.error('/api/chat error:', err);
    res.status(500).json({ error: err.message });
  }
});

const PORT = process.env.PORT || 5000;
if (process.env.NODE_ENV !== 'production') {
  app.listen(PORT, () => console.log(`Server running on port ${PORT}`));
}

export default app;