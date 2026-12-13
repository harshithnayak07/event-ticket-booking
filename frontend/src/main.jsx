import React from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter, Routes, Route } from 'react-router-dom'
import { LandingPage } from './App'
import { RegisterPage } from './pages/Register'
import { LoginPlaceholder } from './pages/LoginPlaceholder'
import './styles.css'

createRoot(document.getElementById('root')).render(
  <BrowserRouter>
    <Routes>
      <Route path="/" element={<LandingPage/>}/>
      <Route path="/register" element={<RegisterPage/>}/>
      <Route path="/login" element={<LoginPlaceholder/>}/>
    </Routes>
  </BrowserRouter>
)
