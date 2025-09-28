import React from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate } from 'react-router-dom';
import { AppProvider } from './context/AppContext';
import { AuthProvider } from './components/AuthProvider';
import '@cloudscape-design/global-styles/index.css';

// Layout
import Layout from './components/Layout';

// Pages
import Login from './pages/Login';
import Home from './pages/Home';
import Datasets from './pages/Datasets';
import Models from './pages/Models';
import Tasks from './pages/Tasks';
import LabelingResults from './pages/LabelingResults';
import AnalyzeResults from './pages/LabelingResults/AnalyzeResults';
import NovaDemo from './pages/NovaDemo';
import CosmosPage from './pages/Cosmos';

// Protected Route component
interface ProtectedRouteProps {
  children: React.ReactNode;
}

function ProtectedRoute({ children }: ProtectedRouteProps) {
  // Check if user is authenticated
  const token = localStorage.getItem('token');
  if (!token) {
    // Redirect to login if not authenticated
    return <Navigate to="/login" replace />;
  }

  return <>{children}</>;
}

function App() {
  return (
    <>
      <AuthProvider>
        <AppProvider>
          <Router>
          <Routes>
            {/* Public route */}
            <Route path="/login" element={<Login />} />

            {/* Protected routes */}
            <Route
              path="/"
              element={
                <ProtectedRoute>
                  <Layout />
                </ProtectedRoute>
              }
            >
              {/* Routes */}
              <Route index element={<Home />} />
              <Route path="datasets" element={<Datasets />} />
              <Route path="models" element={<Models />} />
              <Route path="tasks" element={<Tasks />} />
              <Route path="labeling-results" element={<LabelingResults />} />
              <Route path="labeling-results/:taskId" element={<AnalyzeResults />} />
              <Route path="nova-demo" element={<NovaDemo />} />
              <Route path="cosmos" element={<CosmosPage />} />

              {/* Catch-all route */}
              <Route path="*" element={<Navigate to="/" replace />} />
            </Route>
          </Routes>
          </Router>
        </AppProvider>
      </AuthProvider>
    </>
  );
}

export default App;
