import React, { useState } from "react";
import { RibbonIcon, ShieldIcon, SparkleIcon } from "./Icons";
import { supabase } from "../lib/supabase";
import { CountUp } from "./Motion";

interface InternalLoginProps {
  onLogin: (userId: string) => Promise<void>;
  showToast: (title: string, message: string, type: "success" | "info" | "warning") => void;
}

export function InternalLogin({ onLogin, showToast }: InternalLoginProps) {
  const [username, setUsername] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const loginIdentifier = username.trim().toLowerCase();
    if (!loginIdentifier) {
      showToast("Username Required", "Enter your username to continue.", "warning");
      return;
    }

    setIsSubmitting(true);
    const { data: existing, error: lookupError } = await supabase
      .from("user_profiles")
      .select("id")
      .eq("username", loginIdentifier)
      .maybeSingle();

    setIsSubmitting(false);

    if (lookupError) {
      showToast("Sign-In Failed", "The user profile could not be loaded. Check the Supabase migrations.", "warning");
      return;
    }
    // Only users registered in the database can sign in.
    if (!existing?.id) {
      showToast("Access Denied", "This username is not registered.", "warning");
      return;
    }
    await onLogin(existing.id);
  };

  return (
    <main className="relative min-h-screen overflow-hidden bg-[#fdf6f8] text-[#36212b]">
      {/* Background Soft Pink Blobs */}
      <div className="absolute -left-40 -top-40 h-[34rem] w-[34rem] rounded-full bg-[#fbcfe8]/30 blur-3xl pointer-events-none [animation:drift_24s_ease-in-out_infinite]" />
      <div className="absolute -bottom-52 -right-32 h-[38rem] w-[38rem] rounded-full bg-[#d84679]/15 blur-3xl pointer-events-none [animation:drift_30s_ease-in-out_infinite_reverse]" />

      <div className="relative grid min-h-screen lg:grid-cols-[1.1fr_0.9fr]">
        {/* Left Hero Section (Soft Wine / Rose Gradient) */}
        <section className="aurora lens relative hidden overflow-hidden p-12 text-white lg:flex lg:flex-col justify-between xl:p-16">
          <div className="absolute -right-24 -top-24 h-96 w-96 rounded-full border-[70px] border-white/5 [animation:spin-slow_60s_linear_infinite]" />
          <div className="absolute bottom-28 left-16 h-36 w-36 rounded-full border border-dashed border-white/15 [animation:spin-slow_40s_linear_infinite]" />

          {/* Decorative floating histology cells */}
          {CELLS.map((cell, index) => (
            <span
              key={index}
              className="cell"
              style={{
                top: cell.top,
                left: cell.left,
                width: cell.size,
                height: cell.size,
                animationDelay: `${cell.delay}s`,
                animationDuration: `${cell.duration}s`,
              }}
            />
          ))}

          {/* Logo / Header */}
          <div className="relative flex items-center gap-3 page-enter">
            <RibbonIcon className="h-10 w-10 text-[#f9a8d4]" />
            <div>
              <span className="font-display text-2xl font-bold tracking-tight block">
                Breast Cancer
              </span>
              <span className="text-[9px] font-bold text-[#fbcfe8]/80 tracking-wider uppercase">
                HISTOPATHOLOGY CAD SYSTEM
              </span>
            </div>
          </div>

          {/* Main Title & Description (No model mentioned) */}
          <div className="relative max-w-xl my-auto py-8 stagger">
            <div className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3.5 py-1.5 text-xs font-semibold text-[#fce7f3] backdrop-blur-sm border border-white/15">
              <SparkleIcon className="h-4 w-4 text-[#fce7f3] [animation:spin-slow_6s_linear_infinite]" />
              <span>Computer-Aided Diagnosis (CAD) System</span>
            </div>

            <h1 className="mt-5 font-display text-3xl font-bold leading-snug tracking-tight xl:text-4xl text-gradient-light">
              Multiclass Identification of 8 Breast Tumor Subtypes in Histopathology Images
            </h1>
            <p className="mt-4 max-w-lg text-xs leading-relaxed text-white/80">
              An AI-powered clinical decision support system for analyzing microscopic breast tissue images, featuring <strong>Grad-CAM heatmap</strong> visualizations and integrated clinical interpretation.
            </p>

            {/* Metrics (No model mentioned) */}
            <div className="mt-6 grid max-w-md grid-cols-3 gap-2 text-center">
              <div className="metric-tile rounded-xl bg-white/10 p-2.5 backdrop-blur-xs border border-white/10">
                <p className="font-display text-xl font-bold text-[#fbcfe8]">
                  <CountUp value={98.42} duration={1800} />%
                </p>
                <p className="text-[9px] uppercase tracking-wider text-white/70">System Accuracy</p>
              </div>
              <div className="metric-tile rounded-xl bg-white/10 p-2.5 backdrop-blur-xs border border-white/10">
                <p className="font-display text-xl font-bold text-[#fbcfe8]">
                  <CountUp value={7909} duration={1800} format={(value) => value.toLocaleString("en-US")} />
                </p>
                <p className="text-[9px] uppercase tracking-wider text-white/70">BreakHis Images</p>
              </div>
              <div className="metric-tile rounded-xl bg-white/10 p-2.5 backdrop-blur-xs border border-white/10">
                <p className="font-display text-xl font-bold text-[#fbcfe8]">
                  <CountUp value={8} duration={1200} /> Subtypes
                </p>
                <p className="text-[9px] uppercase tracking-wider text-white/70">4 Benign & 4 Malignant</p>
              </div>
            </div>
          </div>

          <div className="relative flex items-center gap-3 text-xs text-white/50 page-enter delay-3">
            <ShieldIcon className="h-5 w-5 text-[#fbcfe8]" />
            <span>The CAD system is designed to provide a second opinion for anatomic pathologists.</span>
          </div>
        </section>

        {/* Right Section: Clean Login Form */}
        <section className="flex min-h-screen items-center justify-center px-5 py-10 sm:px-10 lg:bg-white/80 backdrop-blur-sm">
          <div className="w-full max-w-md stagger">
            <div className="mb-6 flex items-center gap-2.5 lg:hidden">
              <RibbonIcon className="h-8 w-8 text-[#be3568]" />
              <div>
                <span className="font-display text-lg font-bold text-[#36212b] block">
                  Breast Cancer
                </span>
                <span className="text-[8px] font-bold text-[#a67c8e] tracking-wider uppercase">
                  HISTOPATHOLOGY CAD
                </span>
              </div>
            </div>

            <h2 className="font-display text-3xl font-bold tracking-tight text-gradient">
              Sign In
            </h2>

            {/* Clean Form */}
            <form className="mt-6 space-y-4 stagger" onSubmit={handleSubmit}>
              <div>
                <label className="mb-1.5 block text-xs font-bold text-[#36212b]">
                  Username
                </label>
                <input
                  required
                  type="text"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  className="input-fx w-full rounded-2xl border border-[#f4d7e1] bg-white px-4 py-3.5 text-xs text-[#36212b] outline-none transition focus:border-[#be3568] focus:ring-4 focus:ring-[#faedf2]"
                  placeholder="Username"
                />
              </div>

              <button
                type="submit"
                disabled={isSubmitting}
                className="btn-primary w-full rounded-2xl bg-[#be3568] py-3.5 text-sm font-bold text-white shadow-lg shadow-[#be3568]/20 transition hover:bg-[#a62b58] hover:-translate-y-0.5 mt-2 cursor-pointer"
              >
                <span className="inline-flex items-center justify-center gap-2">
                  {isSubmitting && (
                    <span className="orbit h-4 w-4 rounded-full border-2 border-white/40 border-t-white" />
                  )}
                  {isSubmitting ? "Loading profile..." : "Sign In"}
                </span>
              </button>

            </form>
          </div>
        </section>
      </div>
    </main>
  );
}

const CELLS = [
  { top: "12%", left: "62%", size: 70, delay: 0, duration: 24 },
  { top: "28%", left: "84%", size: 46, delay: -6, duration: 20 },
  { top: "58%", left: "76%", size: 92, delay: -11, duration: 28 },
  { top: "74%", left: "48%", size: 38, delay: -3, duration: 18 },
  { top: "40%", left: "8%", size: 54, delay: -14, duration: 26 },
  { top: "84%", left: "14%", size: 64, delay: -8, duration: 22 },
  { top: "6%", left: "30%", size: 32, delay: -17, duration: 19 },
];
