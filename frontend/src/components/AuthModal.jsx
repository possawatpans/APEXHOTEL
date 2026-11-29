import { useState } from 'react';
 
import { supabase } from '../supabaseClient';
 
import '../AuthModal.css';
 
 
const AUTH_ERROR_MESSAGES = {
 
  invalid_credentials: 'อีเมลหรือรหัสผ่านไม่ถูกต้อง',
 
  email_not_confirmed: 'กรุณายืนยันอีเมลก่อนเข้าสู่ระบบ',
 
  weak_password: 'รหัสผ่านต้องมีอย่างน้อย 8 ตัวอักษร',
 
  user_already_exists: 'อีเมลนี้ถูกใช้งานแล้ว กรุณาเข้าสู่ระบบ',
 
  Failed_to_fetch: 'ไม่สามารถเชื่อมต่อกับเซิร์ฟเวอร์ได้ กรุณาตรวจสอบอินเทอร์เน็ตหรือ URL ของ Supabase',
 
};
 
 
export default function AuthModal({ isOpen, onClose }) {
 
  const [mode, setMode] = useState('login');
 
  const [email, setEmail] = useState('');
 
  const [password, setPassword] = useState('');
 
  const [confirmPassword, setConfirmPassword] = useState('');
 
  const [showPassword, setShowPassword] = useState(false);
 
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
 
  const [busy, setBusy] = useState(false);
 
  const [errorMessage, setErrorMessage] = useState('');
 
  const [successMessage, setSuccessMessage] = useState('');
 
 
  if (!isOpen) return null;
 
 
  const isSignUp = mode === 'signup';
 
 
  function switchMode(newMode) {
 
    setMode(newMode);
 
    setErrorMessage('');
 
    setSuccessMessage('');
 
  }
 
 
  async function handleSubmit(e) {
 
    e.preventDefault();
 
    if (busy) return;
 
    setErrorMessage('');
 
    setSuccessMessage('');
 
 
    const cleanEmail = email.trim();
 
    if (!cleanEmail || !password) {
 
      setErrorMessage('กรุณากรอกอีเมลและรหัสผ่าน');
 
      return;
 
    }
 
 
    if (isSignUp) {
 
      if (password.length < 8) {
 
        setErrorMessage('รหัสผ่านต้องมีอย่างน้อย 8 ตัวอักษร');
 
        return;
 
      }
 
      if (password !== confirmPassword) {
 
        setErrorMessage('รหัสผ่านและการยืนยันรหัสผ่านไม่ตรงกัน');
 
        return;
 
      }
 
    }
 
 
    setBusy(true);
 
    try {
 
      if (isSignUp) {
 
        const { data, error } = await supabase.auth.signUp({
 
          email: cleanEmail,
 
          password,
 
        });
 
        if (error) throw error;
 
 
        if (!data.session) {
 
          setSuccessMessage('สมัครสมาชิกสำเร็จ! กรุณาตรวจสอบอีเมลเพื่อยืนยันตัวตน');
 
          setMode('login');
 
        } else {
 
          onClose();
 
        }
 
      } else {
 
        const { error } = await supabase.auth.signInWithPassword({
 
          email: cleanEmail,
 
          password,
 
        });
 
        if (error) throw error;
 
        onClose();
 
      }
 
    } catch (err) {
 
      setErrorMessage(AUTH_ERROR_MESSAGES[err.code] || err.message || 'เกิดข้อผิดพลาด กรุณาลองใหม่');
 
    } finally {
 
      setBusy(false);
 
    }
 
  }
 
 
  return (
 
    <div className="modal-backdrop" onClick={onClose}>
 
      <div className="modal-content" onClick={(e) => e.stopPropagation()}>
 
        <button className="modal-close" onClick={onClose}>&times;</button>
 
       
 
        <div className="modal-brand">
 
          <h2>APEX</h2>
 
          <p>HOTEL & RESORT</p>
 
        </div>
 
 
        <div className="modal-tabs">
 
          <button
 
            className={!isSignUp ? 'active' : ''}
 
            onClick={() => switchMode('login')}
 
            type="button"
 
          >
 
            เข้าสู่ระบบ
 
          </button>
 
          <button
 
            className={isSignUp ? 'active' : ''}
 
            onClick={() => switchMode('signup')}
 
            type="button"
 
          >
 
            สร้างบัญชี
 
          </button>
 
        </div>
 
 
        <form onSubmit={handleSubmit} className="modal-form">
 
          <div className="form-group">
 
            <label>อีเมล</label>
 
            <input
 
              type="email"
 
              placeholder="name@example.com"
 
              value={email}
 
              onChange={(e) => setEmail(e.target.value)}
 
              required
 
            />
 
          </div>
 
 
          <div className="form-group">
 
            <label>รหัสผ่าน</label>
 
            <div className="password-input-wrapper">
 
              <input
 
                type={showPassword ? 'text' : 'password'}
 
                placeholder="••••••••"
 
                value={password}
 
                onChange={(e) => setPassword(e.target.value)}
 
                required
 
              />
 
              <button
 
                type="button"
 
                className="toggle-password-btn"
 
                onClick={() => setShowPassword(!showPassword)}
 
                tabIndex="-1"
 
              >
 
                {showPassword ? '🙈' : '👁️'}
 
              </button>
 
            </div>
 
          </div>
 
 
          {isSignUp && (
 
            <div className="form-group">
 
              <label>ยืนยันรหัสผ่าน</label>
 
              <div className="password-input-wrapper">
 
                <input
 
                  type={showConfirmPassword ? 'text' : 'password'}
 
                  placeholder="••••••••"
 
                  value={confirmPassword}
 
                  onChange={(e) => setConfirmPassword(e.target.value)}
 
                  required
 
                />
 
                <button
 
                  type="button"
 
                  className="toggle-password-btn"
 
                  onClick={() => setShowConfirmPassword(!showConfirmPassword)}
 
                  tabIndex="-1"
 
                >
 
                  {showConfirmPassword ? '🙈' : '👁️'}
 
                </button>
 
              </div>
 
            </div>
 
          )}
 
 
          {errorMessage && <p className="form-error">{errorMessage}</p>}
 
          {successMessage && <p className="form-success">{successMessage}</p>}
 
 
          <button type="submit" className="btn-gold-fill modal-submit" disabled={busy}>
 
            {busy ? 'กำลังประมวลผล...' : (isSignUp ? 'สมัครสมาชิก' : 'เข้าสู่ระบบ')}
 
          </button>
 
        </form>
 
      </div>
 
    </div>
 
  );
 
}