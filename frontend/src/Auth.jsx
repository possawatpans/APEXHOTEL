import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { supabase } from './supabaseClient';

const BACKEND_URL = import.meta.env.VITE_BACKEND_URL || 'https://apexhotel-lemon.vercel.app';

// session: undefined = กำลังโหลด, null = ยังไม่ล็อกอิน | isAdmin: null = กำลังตรวจสอบ
export function useAuth() {
  const [session, setSession] = useState(undefined);
  const [isAdmin, setIsAdmin] = useState(null);
  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => subscription.unsubscribe();
  }, []);
  useEffect(() => {
    if (session === undefined) return;
    if (!session) { setIsAdmin(false); return; }
    setIsAdmin(null);
    supabase.rpc('is_admin').then(({ data }) => setIsAdmin(data === true));
  }, [session?.user?.id]); // eslint-disable-line
  return { session, isAdmin };
}

// วงกลมรูปโปรไฟล์ — ใช้ avatar_url ใน user_metadata ถ้าไม่มีจะแสดงตัวอักษรแรกของชื่อ/อีเมล
export function Avatar({ user, size = 38, to, className = '' }) {
  const url = user?.user_metadata?.avatar_url;
  const label = (user?.user_metadata?.full_name || user?.email || '?').trim().charAt(0).toUpperCase();
  const inner = url ? <img src={url} alt="" /> : <span>{label}</span>;
  const style = { width: size, height: size, fontSize: size * 0.42 };
  return to
    ? <Link to={to} className={`avatar ${className}`} style={style} title="โปรไฟล์และการจองของฉัน">{inner}</Link>
    : <span className={`avatar ${className}`} style={style}>{inner}</span>;
}

export function AuthForm({ onDone }) {
  const [mode, setMode] = useState('login');
  const [f, setF] = useState({ name: '', email: '', password: '' });
  const [err, setErr] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  const submit = async (e) => {
    e.preventDefault(); setErr(''); setMsg(''); setBusy(true);
    const res = mode === 'login'
      ? await supabase.auth.signInWithPassword({ email: f.email, password: f.password })
      : await supabase.auth.signUp({ email: f.email, password: f.password, options: { data: { full_name: f.name } } });

    if (res.error) {
      setBusy(false);
      return setErr(res.error.message);
    }

    // ยิง API ไปที่ Backend เพื่อส่งอีเมลต้อนรับทันทีที่สมัครสำเร็จ
    if (mode === 'register') {
      try {
        await fetch(`${BACKEND_URL}/api/send-welcome`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: f.email, name: f.name }),
        });
      } catch (mailErr) {
        console.error('Failed to trigger welcome email:', mailErr);
      }
    }

    setBusy(false);
    if (mode === 'register' && !res.data.session) return setMsg('สมัครสำเร็จ — กรุณากดลิงก์ยืนยันในอีเมล แล้วกลับมาเข้าสู่ระบบ');
    onDone?.();
  };

  return (
    <form className="auth-f" onSubmit={submit}>
      <div className="tabs">
        <button type="button" className={mode === 'login' ? 'on' : ''} onClick={() => setMode('login')}>เข้าสู่ระบบ</button>
        <button type="button" className={mode === 'register' ? 'on' : ''} onClick={() => setMode('register')}>สมัครสมาชิก</button>
      </div>
      {mode === 'register' && <label className="fld"><span>ชื่อ-นามสกุล</span><input required value={f.name} onChange={set('name')} /></label>}
      <label className="fld"><span>อีเมล</span><input type="email" required value={f.email} onChange={set('email')} /></label>
      <label className="fld"><span>รหัสผ่าน</span><input type="password" required minLength={6} value={f.password} onChange={set('password')} /></label>
      {err && <p className="ad-err">{err}</p>}
      {msg && <p className="auth-ok">{msg}</p>}
      <button className="btn fill" disabled={busy}>{busy ? '…' : mode === 'login' ? 'เข้าสู่ระบบ' : 'สร้างบัญชี'}</button>
    </form>
  );
}

// ครอบหน้าที่เฉพาะแอดมิน: ยังไม่ล็อกอิน -> ฟอร์มล็อกอิน | ไม่ใช่แอดมิน -> แจ้งไม่มีสิทธิ์
export function AdminGate({ children }) {
  const { session, isAdmin } = useAuth();
  if (session === undefined || (session && isAdmin === null)) return <div className="ad-center muted">Loading…</div>;
  if (!session) return (
    <div className="ad-center"><div className="panel ad-login">
      <div className="brand"><b>DEL LUNA</b><small>CONCIERGE CONSOLE</small></div>
      <AuthForm /><Link to="/" className="muted ad-back">← กลับหน้าเว็บ</Link>
    </div></div>
  );
  if (!isAdmin) return (
    <div className="ad-center"><div className="panel ad-login">
      <p>บัญชี <b>{session.user.email}</b> ไม่มีสิทธิ์เข้าหน้านี้</p>
      <button className="btn ghost" onClick={() => supabase.auth.signOut()}>SIGN OUT</button>
      <Link to="/" className="muted ad-back">← กลับหน้าเว็บ</Link>
    </div></div>
  );
  return typeof children === 'function' ? children(session) : children;
}
