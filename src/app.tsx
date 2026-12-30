import {
  BrowserRouter as Router,
  Routes,
  Route,
  Navigate,
} from "react-router-dom";
import Layout from "@/components/layout";
import InspectorPage from "@/pages/inspector-page";
import ChatPage from "@/pages/chat-page";
import { AuthProvider } from "@/lib/auth-context";
import PerigonLogin from "@/components/perigon-login";
import { useAuth } from "@/lib/auth-context";

function AppContent() {
  const { authCheckStatus } = useAuth();

  // Show Perigon login only if auth check was triggered and failed
  if (authCheckStatus === "unauthenticated") {
    return <PerigonLogin />;
  }

  return (
    <>
      <Routes>
        <Route path="/" element={<InspectorPage />} />
        <Route path="/inspector" element={<Navigate to="/" replace />} />
        <Route path="/chat" element={<ChatPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <Router>
        <Layout>
          <AppContent />
        </Layout>
      </Router>
    </AuthProvider>
  );
}
