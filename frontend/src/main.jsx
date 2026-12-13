import React from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter, Routes, Route } from 'react-router-dom'
import { LandingPage } from './App'
import { RegisterPage } from './pages/Register'
import { LoginPage, SignedInRoute } from './pages/Login'
import { EventsPage } from './pages/Events'
import { MyBookingsPage } from './pages/MyBookings'
import { AdminPage } from './pages/Admin'
import { AuthProvider } from './lib/AuthSession'
import './styles.css'

createRoot(document.getElementById('root')).render(
  <BrowserRouter>
    <AuthProvider>
      <Routes>
        <Route path="/" element={<LandingPage/>}/>
        <Route path="/register" element={<RegisterPage/>}/>
        <Route path="/login" element={<LoginPage/>}/>
        <Route path="/events" element={<SignedInRoute role="customer"><EventsPage/></SignedInRoute>}/>
        <Route path="/my-bookings" element={<SignedInRoute role="customer"><MyBookingsPage/></SignedInRoute>}/>
        <Route path="/admin" element={<SignedInRoute role="admin"><AdminPage/></SignedInRoute>}/>
      </Routes>
    </AuthProvider>
  </BrowserRouter>
)
