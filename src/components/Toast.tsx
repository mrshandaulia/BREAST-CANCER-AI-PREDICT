import React from "react";
import { CheckCircleIcon, AlertCircleIcon, XIcon } from "./Icons";

export interface ToastMessage {
  id: string;
  type: "success" | "info" | "warning";
  title: string;
  message: string;
}

export function ToastContainer({
  toasts,
  onDismiss,
}: {
  toasts: ToastMessage[];
  onDismiss: (id: string) => void;
}) {
  if (toasts.length === 0) return null;

  return (
    <div className="fixed bottom-6 right-6 z-50 flex flex-col gap-3 max-w-sm w-full pointer-events-none">
      {toasts.map((toast) => (
        <div
          key={toast.id}
          className={`toast-enter relative overflow-hidden pointer-events-auto flex items-start gap-3 rounded-2xl p-4 shadow-2xl border backdrop-blur-md transition-all duration-300 hover:-translate-x-1 ${
            toast.type === "success"
              ? "bg-[#18392b]/95 text-white border-[#276749]"
              : toast.type === "warning"
              ? "bg-[#4a2e12]/95 text-white border-[#9c6328]"
              : "bg-[#4b2536]/95 text-white border-[#743b54]"
          }`}
        >
          <div className="mt-0.5 shrink-0 pop-in delay-1">
            {toast.type === "success" && <CheckCircleIcon className="h-5 w-5 text-[#48bb78]" />}
            {toast.type === "warning" && <AlertCircleIcon className="h-5 w-5 text-[#ecc94b]" />}
            {toast.type === "info" && <CheckCircleIcon className="h-5 w-5 text-[#f687b3]" />}
          </div>
          <div className="flex-1 text-xs">
            <h4 className="font-bold text-sm tracking-tight">{toast.title}</h4>
            <p className="mt-0.5 text-white/80 leading-relaxed">{toast.message}</p>
          </div>
          <button
            onClick={() => onDismiss(toast.id)}
            className="text-white/60 hover:text-white p-1 rounded-lg transition"
            aria-label="Dismiss notification"
          >
            <XIcon className="h-4 w-4 transition duration-300 hover:rotate-90" />
          </button>
          <span
            className={`toast-progress absolute inset-x-0 bottom-0 h-0.5 ${
              toast.type === "success" ? "bg-[#48bb78]" : toast.type === "warning" ? "bg-[#ecc94b]" : "bg-[#f687b3]"
            }`}
          />
        </div>
      ))}
    </div>
  );
}
