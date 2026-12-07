import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter, Routes, Route } from 'react-router-dom'
import './index.css'
import App from './App.jsx'
import Menu from './Menu.jsx'
import Profile from './Profile.jsx'
import Admin from './Admin.jsx'
import TableEditor from './TableEditor.jsx'

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<App />} />
        <Route path="/menu" element={<Menu />} />
        <Route path="/profile" element={<Profile />} />
        <Route path="/admin" element={<Admin />} />
        <Route path="/editor" element={<TableEditor />} />
      </Routes>
    </BrowserRouter>
  </StrictMode>,
)
