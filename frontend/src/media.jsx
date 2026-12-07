import { useState, useEffect } from 'react';

// คลังภาพ Unsplash คุณภาพสูงสำหรับรถยนต์ (กรณีไม่ได้ระบุ image_url ใน DB)
const CAR_PRESETS = [
  { keywords: ['yaris', 'ativ', 'eco'], url: 'https://images.unsplash.com/photo-1549399542-7e3f8b79c341?auto=format&fit=crop&w=800&q=80' },
  { keywords: ['city', 'honda city'], url: 'https://images.unsplash.com/photo-1590362891991-f776e747a588?auto=format&fit=crop&w=800&q=80' },
  { keywords: ['civic'], url: 'https://images.unsplash.com/photo-1605559424843-9e4c228bf1c2?auto=format&fit=crop&w=800&q=80' },
  { keywords: ['altis', 'corolla'], url: 'https://images.unsplash.com/photo-1621007947382-bb3c3994e3fb?auto=format&fit=crop&w=800&q=80' },
  { keywords: ['camry'], url: 'https://images.unsplash.com/photo-1621007947382-bb3c3994e3fb?auto=format&fit=crop&w=800&q=80' },
  { keywords: ['fortuner', 'suv'], url: 'https://images.unsplash.com/photo-1533473359331-0135ef1b58bf?auto=format&fit=crop&w=800&q=80' },
  { keywords: ['commuter', 'van'], url: 'https://images.unsplash.com/photo-1544620347-c4fd4a3d5957?auto=format&fit=crop&w=800&q=80' },
  { keywords: ['veloz', 'mpv'], url: 'https://images.unsplash.com/photo-1549399542-7e3f8b79c341?auto=format&fit=crop&w=800&q=80' },
];

export const carImage = (c) => {
  if (c.image_url || c.image || c.photo_url) return c.image_url || c.image || c.photo_url;
  const name = (c.car_name || '').toLowerCase();
  const match = CAR_PRESETS.find((p) => p.keywords.some((k) => name.includes(k)));
  return match ? match.url : 'https://images.unsplash.com/photo-1552519507-da3b142c6e3d?auto=format&fit=crop&w=800&q=80';
};

// คลังภาพ Unsplash คุณภาพสูงสำหรับอาหาร
const FOOD_PRESETS = [
  [/ต้มยำ|tom ?yum/i, 'https://images.unsplash.com/photo-1547592166-23ac45744acd?auto=format&fit=crop&w=500&q=80'],
  [/ผัดไทย|pad ?thai/i, 'https://images.unsplash.com/photo-1559847844-5315695dadae?auto=format&fit=crop&w=500&q=80'],
  [/สลัด|salad/i, 'https://images.unsplash.com/photo-1512621776951-a57141f2eefd?auto=format&fit=crop&w=500&q=80'],
  [/ซุป|soup/i, 'https://images.unsplash.com/photo-1547592166-23ac45744acd?auto=format&fit=crop&w=500&q=80'],
  [/สเต็ก|steak|เนื้อ|beef/i, 'https://images.unsplash.com/photo-1544025162-d76694265947?auto=format&fit=crop&w=500&q=80'],
  [/พิซซ่า|pizza/i, 'https://images.unsplash.com/photo-1513104890138-7c749659a591?auto=format&fit=crop&w=500&q=80'],
  [/เบอร์เกอร์|burger/i, 'https://images.unsplash.com/photo-1568901346375-23c9450c58cd?auto=format&fit=crop&w=500&q=80'],
  [/พาสต้า|สปาเก็ตตี้|pasta|spaghetti/i, 'https://images.unsplash.com/photo-1621996346565-e3d5d6281318?auto=format&fit=crop&w=500&q=80'],
  [/แซลมอน|salmon|fish/i, 'https://images.unsplash.com/photo-1467003909585-2f8a72700288?auto=format&fit=crop&w=500&q=80'],
  [/กาแฟ|coffee|latte/i, 'https://images.unsplash.com/photo-1509042239860-f550ce710b93?auto=format&fit=crop&w=500&q=80'],
  [/เค้ก|cake|ของหวาน|dessert/i, 'https://images.unsplash.com/photo-1578985545062-69928b1d9587?auto=format&fit=crop&w=500&q=80'],
];

export const foodImage = (m) => {
  if (m.image_url || m.image || m.photo_url) return m.image_url || m.image || m.photo_url;
  const match = FOOD_PRESETS.find(([re]) => re.test(m.item_name || '') || re.test(m.cat || ''));
  return match ? match[1] : 'https://images.unsplash.com/photo-1504674900247-0877df9cc836?auto=format&fit=crop&w=500&q=80';
};

// คอมโพเนนต์แสดงภาพ ป้องกันภาพเสียเมื่อ URL โหลดไม่สำเร็จ
export function Pic({ src, alt, className = '' }) {
  const [bad, setBad] = useState(false);
  useEffect(() => setBad(false), [src]);
  return (
    <div className={`pic ${className}`}>
      {src && !bad ? <img src={src} alt={alt} loading="lazy" onError={() => setBad(true)} /> : <span className="pic-ph">✦</span>}
    </div>
  );
}