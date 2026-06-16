import { Routes, Route, Navigate } from 'react-router-dom'
import AssetManager from './pages/AssetManager'

function App() {
  return (
    <Routes>
      <Route path="/" element={<Navigate to="/assets/manager" replace />} />
      <Route path="/assets/manager" element={<AssetManager />} />
    </Routes>
  )
}

export default App
