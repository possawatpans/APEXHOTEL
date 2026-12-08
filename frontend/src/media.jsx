import { useState, useEffect } from 'react';

// 1. ดึงรูปรถจากคอลัมน์ image_url ในตาราง cars
export const carImage = (c) => c.image_url || c.image || c.photo_url || null;

// 2. ดึงรูปอาหารจากคอลัมน์ image_url ในตาราง menu_items
export const foodImage = (m) => m.image_url || m.image || m.photo_url || null;

// คอมโพเนนต์แสดงรูปทั่วไป (ถ้าไม่มี URL หรือรูปเสีย จะแสดงกรอบทอง ✦ แทน)
export function Pic({ src, alt, className = '' }) {
  const [bad, setBad] = useState(false);
  useEffect(() => setBad(false), [src]);
  return (
    <div className={`pic ${className}`}>
      {src && !bad ? <img src={src} alt={alt} loading="lazy" onError={() => setBad(true)} /> : <span className="pic-ph">✦</span>}
    </div>
  );
}

// ----------------------------------------------------
// ระบบวาดลายเส้น SVG สำหรับรถ (เมื่อยังไม่ได้ใส่รูปใน Supabase)
// ----------------------------------------------------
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