import React, { useState, useRef, useEffect } from "react";
import { ChatMessage, HistopathologySample } from "../types";
import { SparkleIcon, XIcon, ArrowUpRight } from "./Icons";
import { supabase } from "../lib/supabase";
import { AssistantResponse } from "./AssistantResponse";
import { apiUrl } from "../lib/api";

const welcomeMessage: ChatMessage = {
  id: "welcome",
  sender: "gemini",
  text: "Hello! I am a breast histopathology education assistant. I can explain model output and general concepts. My answers are not diagnoses; examination results must be verified by an anatomical pathologist.",
  timestamp: "Just now",
};

interface GeminiChatbotProps {
  userId: string;
  currentSample?: HistopathologySample | null;
  isOpen: boolean;
  onClose: () => void;
  showToast: (title: string, message: string, type: "success" | "info" | "warning") => void;
}

export function GeminiChatbot({ userId, currentSample, isOpen, onClose, showToast }: GeminiChatbotProps) {
  const [messages, setMessages] = useState<ChatMessage[]>([welcomeMessage]);
  const [inputPrompt, setInputPrompt] = useState("");
  const [isTyping, setIsTyping] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  const quickQuestions = [
    "Explain the eight breast tumor subtypes",
    "How do I read a Grad-CAM heatmap?",
    "Why is Macenko stain normalization used?",
    "What is the difference between benign and malignant lesions?",
    "What follow-up is recommended for this result?",
  ];

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages, isTyping]);

  useEffect(() => {
    if (!isOpen) return;
    let active = true;
    const loadMessages = async () => {
      let query = supabase
        .from("chat_messages")
        .select("id, sender, message, created_at")
        .eq("user_id", userId)
        .order("created_at", { ascending: true });
      query = currentSample?.id ? query.eq("context_id", currentSample.id) : query.is("context_id", null);
      const { data, error } = await query;
      if (!active) return;
      if (error) {
        showToast("Chat History Failed to Load", error.message, "warning");
        return;
      }
      if (data?.length) {
        setMessages(data.map((message) => ({
          id: message.id,
          sender: message.sender as ChatMessage["sender"],
          text: message.message,
          timestamp: new Date(message.created_at).toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit" }),
        })));
      } else setMessages([welcomeMessage]);
    };
    void loadMessages();
    return () => { active = false; };
  }, [currentSample?.id, isOpen, showToast, userId]);

  const handleSend = async (textToSend?: string) => {
    const text = (textToSend || inputPrompt).trim();
    if (!text || isTyping) return;

    const userMsg: ChatMessage = {
      id: `msg-${Date.now()}`,
      sender: "user",
      text,
      timestamp: new Date().toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit" }),
    };

    setMessages((prev) => [...prev, userMsg]);
    setInputPrompt("");
    setIsTyping(true);
    const contextId = currentSample?.id ?? null;
    try {
      const { error: userMessageError } = await supabase.from("chat_messages").insert({
        user_id: userId,
        context_id: contextId,
        sender: "user",
        message: text,
      });
      if (userMessageError) showToast("Message Not Saved", userMessageError.message, "warning");

      const history = messages
        .filter((message) => message.id !== "welcome" && (message.sender === "user" || message.sender === "gemini"))
        .slice(-12)
        .map((message) => ({
          role: message.sender === "user" ? "user" : "model",
          text: message.text,
        }));
      const response = await fetch(apiUrl("/api/gemini/chat"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message: text,
          history,
          context: currentSample ? {
            category: currentSample.category,
            subtype: currentSample.subtype,
            stainMethod: currentSample.stainMethod,
            confidence: currentSample.modelConfidence,
            probabilities: currentSample.classProbabilities,
          } : {},
        }),
      });
      const data = await response.json().catch((): { text?: string; error?: string } => ({}));
      if (!response.ok || !data.text) {
        throw new Error(data.error || "Gemini could not answer. Check the backend configuration.");
      }
      const geminiMsg: ChatMessage = {
        id: `msg-${Date.now() + 1}`,
        sender: "gemini",
        text: data.text,
        timestamp: new Date().toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" }),
      };
      setMessages((prev) => [...prev, geminiMsg]);
      void supabase.from("chat_messages").insert({
        user_id: userId,
        context_id: contextId,
        sender: "gemini",
        message: data.text,
      }).then(({ error }) => {
        if (error) showToast("Chat Reply Not Saved", error.message, "warning");
      });
    } catch (error) {
      const message = error instanceof Error
        ? error.message
        : "Gemini could not answer. Check the backend configuration.";
      showToast("Gemini Reply Failed", message, "warning");
    } finally {
      setIsTyping(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="slide-panel fixed inset-y-0 right-0 z-50 flex w-full max-w-md flex-col border-l border-[#f4d7e1] bg-white shadow-2xl shadow-[#be3568]/20">
      {/* Chatbot Header */}
      <div className="flex items-center justify-between border-b border-[#eedde2] bg-gradient-to-r from-[#be3568] via-[#d84679] to-[#a62b58] bg-[length:200%_100%] [animation:gradient-pan_8s_ease_infinite] p-4 text-white">
        <div className="flex items-center gap-2.5">
          <div className="grid h-8 w-8 place-items-center rounded-xl bg-white/20 text-white pulse-dot">
            <SparkleIcon className="h-4 w-4 [animation:spin-slow_8s_linear_infinite]" />
          </div>
          <div>
            <h3 className="font-display text-sm font-bold tracking-tight">Clinical AI Assistant</h3>
            <p className="text-[10px] text-white/80">Education & Diagnostic Decision Support</p>
          </div>
        </div>
        <button
          onClick={onClose}
          className="rounded-full bg-white/15 p-1.5 text-white hover:bg-white/30 hover:rotate-90 transition duration-300 cursor-pointer"
          aria-label="Close AI Assistant"
        >
          <XIcon className="h-4 w-4" />
        </button>
      </div>

      {/* Current Sample Reference Badge (if available) */}
      {currentSample && (
        <div className="bg-[#faedf2] px-4 py-2 border-b border-[#f4d7e1] text-[11px] text-[#be3568] flex items-center justify-between">
          <span>
            Opened Sample: <strong>{currentSample.sampleCode}</strong>
            {currentSample.magnification !== "Not specified" && <> ({currentSample.magnification})</>}
          </span>
          <span className="rounded-full bg-[#f4d7e1] px-2 py-0.5 text-[9px] font-bold text-[#be3568]">
            {currentSample.subtypeCode}
          </span>
        </div>
      )}

      {/* Messages Scroll Area */}
      <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-[#fdf6f8]/70">
        {messages.map((msg) => (
          <div
            key={msg.id}
            className={`pop-in flex flex-col ${msg.sender === "user" ? "items-end" : "items-start"}`}
          >
            <div
              className={`rounded-2xl p-3.5 text-[13px] leading-5 shadow-xs ${
                msg.sender === "user"
                  ? "max-w-[85%] bg-gradient-to-br from-[#d84679] to-[#be3568] text-white rounded-br-none shadow-md shadow-[#be3568]/20"
                  : "max-w-[96%] bg-white text-slate-800 border border-[#f4d7e1] rounded-bl-none"
              }`}
            >
              {msg.sender === "gemini" ? <AssistantResponse text={msg.text} /> : msg.text}
            </div>
            <span className="mt-1 px-1 text-[9px] text-slate-400">{msg.timestamp}</span>
          </div>
        ))}

        {isTyping && (
          <div className="pop-in flex items-center gap-1.5 bg-white p-3 rounded-2xl rounded-bl-none border border-[#f4d7e1] max-w-[120px]">
            <span className="typing-dot h-2 w-2 rounded-full bg-[#be3568]" />
            <span className="typing-dot h-2 w-2 rounded-full bg-[#be3568]" />
            <span className="typing-dot h-2 w-2 rounded-full bg-[#be3568]" />
          </div>
        )}
        <div ref={messagesEndRef} />
      </div>

      {/* Recommended Prompt Pills */}
      <div className="p-3 border-t border-[#f4d7e1] bg-white overflow-x-auto whitespace-nowrap space-x-1.5 scrollbar-none">
        {quickQuestions.map((q, idx) => (
          <button
            key={idx}
            onClick={() => handleSend(q)}
            disabled={isTyping}
            className="chip inline-block rounded-full bg-[#faedf2] px-3 py-1 text-[10px] font-bold text-[#be3568] hover:bg-[#be3568] hover:text-white transition cursor-pointer border border-[#f4d7e1] disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {q}
          </button>
        ))}
      </div>

      {/* Input Bar */}
      <div className="p-3.5 border-t border-[#f4d7e1] bg-white">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleSend();
          }}
          className="flex items-center gap-2"
        >
          <input
            type="text"
            value={inputPrompt}
            onChange={(e) => setInputPrompt(e.target.value)}
            disabled={isTyping}
            placeholder="Ask about subtype characteristics or clinical recommendations..."
            className="input-fx flex-1 rounded-xl border border-[#f4d7e1] bg-[#fdf6f8]/40 px-3.5 py-2.5 text-xs text-slate-900 outline-none focus:border-[#be3568] focus:bg-white transition"
          />
          <button
            type="submit"
            disabled={isTyping}
            className="btn-primary grid h-9 w-9 place-items-center rounded-xl bg-[#be3568] text-white hover:bg-[#a62b58] transition shadow-xs cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
            aria-label="Send question"
          >
            <ArrowUpRight className="h-4 w-4" />
          </button>
        </form>
        <p className="mt-1.5 text-center text-[9px] text-slate-400">
          Clinical AI Assistant · A second-opinion aid for specialist physicians.
        </p>
      </div>
    </div>
  );
}
