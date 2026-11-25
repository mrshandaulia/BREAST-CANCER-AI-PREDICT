import React, { useEffect, useState } from "react";
import { DoctorDashboard } from "./components/DoctorDashboard";
import { InternalLogin } from "./components/InternalLogin";
import { ToastContainer, ToastMessage } from "./components/Toast";
import { supabase } from "./lib/supabase";

interface SignedInUser {
  id: string;
}

const SESSION_STORAGE_KEY = "mwm-current-user-id";

const readStoredUserId = () => {
  try {
    return localStorage.getItem(SESSION_STORAGE_KEY);
  } catch {
    return null;
  }
};

const writeStoredUserId = (userId: string | null) => {
  try {
    if (userId) localStorage.setItem(SESSION_STORAGE_KEY, userId);
    else localStorage.removeItem(SESSION_STORAGE_KEY);
  } catch {
    // Penyimpanan peramban tidak tersedia; sesi hanya bertahan selama halaman terbuka.
  }
};

export default function App() {
  const [currentUser, setCurrentUser] = useState<SignedInUser | null>(null);
  const [isSessionLoading, setIsSessionLoading] = useState(true);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const showToast = (title: string, message: string, type: "success" | "info" | "warning" = "info") => {
    const id = Date.now().toString() + Math.random().toString(36).substring(2, 5);
    const newToast: ToastMessage = { id, title, message, type };
    setToasts((prev) => [...prev, newToast]);

    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4500);
  };

  const handleDismissToast = (id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  };

  const loadUserProfile = async (userId: string) => {
    const { data, error } = await supabase
      .from("user_profiles")
      .select("role, status")
      .eq("id", userId)
      .single();

    if (error || !data || data.role !== "doctor" || data.status !== "Aktif") {
      writeStoredUserId(null);
      setCurrentUser(null);
      if (error) showToast("Profile Not Found", "Check the Supabase migrations and this account's profile.", "warning");
      else showToast("Access Denied", "This application is available only to active doctor accounts.", "warning");
      return;
    }
    writeStoredUserId(userId);
    setCurrentUser({ id: userId });
  };

  useEffect(() => {
    const storedUserId = readStoredUserId();
    if (storedUserId) void loadUserProfile(storedUserId).finally(() => setIsSessionLoading(false));
    else setIsSessionLoading(false);
  }, []);

  const handleLogout = () => {
    writeStoredUserId(null);
    setCurrentUser(null);
    showToast("Session Ended", "You have signed out of the application.", "info");
  };

  return (
    <>
      {currentUser && (
        <DoctorDashboard
          userId={currentUser.id}
          onLogout={handleLogout}
          showToast={showToast}
        />
      )}

      {!currentUser && !isSessionLoading && (
        <InternalLogin onLogin={loadUserProfile} showToast={showToast} />
      )}

      <ToastContainer toasts={toasts} onDismiss={handleDismissToast} />
    </>
  );
}
