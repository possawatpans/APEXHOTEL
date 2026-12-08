import { useState, useEffect } from 'react';

// รูปรถ: ใช้เฉพาะ image_url ที่ระบุไว้ในตาราง cars (รูปที่ตรงรุ่นจริง)
// เดิมเดารูปจากคำในชื่อรถ ทำให้ได้รูปไม่ตรงรุ่น จึงเอาออก — ถ้ายังไม่มีรูปจะแสดงกรอบลายเส้นรถแทน
export const carImage = (c) => c.image_url || c.image || c.photo_url || null;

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

// ===== กรอบแทนรูปรถ (ลายเส้นทอง) ใช้เมื่อรถรุ่นนั้นยังไม่มีรูปจริงใน image_url =====
const carKind = (c) => {
  const t = `${c.category || ''} ${c.car_name || ''}`.toLowerCase();
  if (/van|commuter|hiace|alphard|vellfire/.test(t)) return 'van';
  if (/suv|mpv|fortuner|veloz|cr-v|hr-v|pajero/.test(t)) return 'suv';
  return 'sedan';
};
const BODY = {
  sedan: { body: 'M14 70 L20 58 Q26 52 44 50 L70 46 Q86 28 112 26 L146 26 Q168 28 182 44 L206 50 Q222 54 226 66 L228 72 L14 72 Z', glass: 'M84 46 Q95 32 114 31 L142 31 Q160 33 171 46 Z', wheels: [58, 184] },
  suv: { body: 'M12 72 L16 52 Q22 46 40 44 L62 42 Q72 22 98 20 L168 20 Q190 22 200 42 L218 46 Q230 50 230 62 L230 72 Z', glass: 'M76 42 Q84 27 100 26 L166 26 Q182 28 190 42 Z', wheels: [58, 186] },
  van: { body: 'M10 72 L10 38 Q10 28 22 27 L168 24 Q196 24 208 44 L228 52 Q234 56 234 66 L234 72 Z', glass: 'M24 34 L66 33 L66 52 L24 52 Z M74 33 L116 32 L116 52 L74 52 Z M124 32 L166 31 Q184 33 194 46 L194 52 L124 52 Z', wheels: [58, 190] },
};

export function CarPlate({ car, className = '' }) {
  const k = BODY[carKind(car)];
  return (
    <div className={`pic car-plate ${className}`}>
      <svg viewBox="0 0 244 96" role="img" aria-label={car.car_name}>
        <path d={k.body} /><path d={k.glass} />
        {k.wheels.map((x) => <circle key={x} cx={x} cy="74" r="12" />)}
        {k.wheels.map((x) => <circle key={`h${x}`} cx={x} cy="74" r="4" />)}
      </svg>
    </div>
  );
}

// แสดงรูปรถจริง ถ้าไม่มีรูปหรือรูปโหลดไม่ขึ้น จะใช้กรอบลายเส้นแทน (ไม่แสดงรูปผิดรุ่น)
export function CarMedia({ car, className = '' }) {
  const src = carImage(car);
  const [bad, setBad] = useState(false);
  useEffect(() => setBad(false), [src]);
  if (!src || bad) return <CarPlate car={car} className={className} />;
  return (
    <div className={`pic ${className}`}>
      <img src={src} alt={car.car_name} loading="lazy" onError={() => setBad(true)} />
    </div>
  );
}
