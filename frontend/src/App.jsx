import { BrowserRouter, Route, Routes } from 'react-router-dom'
import { ProtectedRoute, ScrollToTop } from './components'
import AuthForm from './pages/AuthForm'
import Collections from './pages/Collections'
import EditEvent from './pages/EditEvent'
import EventDetails from './pages/EventDetails'
import EventStudio from './pages/EventStudio'
import Explore from './pages/Explore'
import Home from './pages/Home'
import Landing from './pages/Landing'
import NotFound from './pages/NotFound'
import Profile from './pages/Profile'
import { AuthProvider, ToastProvider } from './providers'
import './App.css'

export default function App() {
  return <BrowserRouter>
    <ToastProvider>
      <AuthProvider>
        <ScrollToTop />
        <Routes>
          <Route path="/" element={<Landing />} />
          <Route path="/login" element={<AuthForm />} />
          <Route path="/register" element={<AuthForm register />} />
          <Route path="/explore" element={<Explore />} />
          <Route path="/events/:id" element={<EventDetails />} />
          <Route path="/home" element={<ProtectedRoute><Home /></ProtectedRoute>} />
          <Route path="/profile" element={<ProtectedRoute><Profile /></ProtectedRoute>} />
          <Route path="/saved" element={<ProtectedRoute><Collections collection="saved" /></ProtectedRoute>} />
          <Route path="/registered" element={<ProtectedRoute><Collections collection="registered" /></ProtectedRoute>} />
          <Route path="/publisher" element={<ProtectedRoute roles={['PUBLISHER']}><EventStudio mode="publisher" /></ProtectedRoute>} />
          <Route path="/publisher/events/:id/edit" element={<ProtectedRoute roles={['PUBLISHER']}><EditEvent backTo="/publisher" /></ProtectedRoute>} />
          <Route path="/admin" element={<ProtectedRoute roles={['ADMIN']}><EventStudio mode="admin" /></ProtectedRoute>} />
          <Route path="/admin/events/:id/edit" element={<ProtectedRoute roles={['ADMIN']}><EditEvent backTo="/admin" /></ProtectedRoute>} />
          <Route path="*" element={<NotFound />} />
        </Routes>
      </AuthProvider>
    </ToastProvider>
  </BrowserRouter>
}
