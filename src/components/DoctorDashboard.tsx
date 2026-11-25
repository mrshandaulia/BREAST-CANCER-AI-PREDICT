import React, { useState } from "react"
import { HistopathologySample, HistoryRecord, DoctorProfile } from "../types"
import {
  RibbonIcon,
  GridIcon,
  UploadIcon,
  HistoryIcon,
  UserIcon,
  LogoutIcon,
  SearchIcon,
  ScanIcon,
  SparkleIcon,
  TrashIcon,
  DownloadIcon,
  XIcon,
  HeartIcon,
} from "./Icons"
import { AIDiagnosticView } from "./AIDiagnosticView"
import { CountUp } from "./Motion"
import { BiologyStory } from "./BiologyStory"
import { GeminiChatbot } from "./GeminiChatbot"
import { supabase } from "../lib/supabase"

interface DoctorDashboardProps {
  userId: string
  onLogout: () => void
  showToast: (
    title: string,
    message: string,
    type: "success" | "info" | "warning",
  ) => void
}

export function DoctorDashboard({
  userId,
  onLogout,
  showToast,
}: DoctorDashboardProps) {
  const [activeTab, setActiveTab] =
    useState<"dashboard" | "cad" | "history" | "profile">("dashboard")
  const [isChatbotOpen, setIsChatbotOpen] = useState(false)
  const [activeChatSample, setActiveChatSample] =
    useState<HistopathologySample | null>(null)
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false)

  // History State (Starts empty, doctor uploads manually)
  const [historyList, setHistoryList] = useState<HistoryRecord[]>([])
  const [historySearch, setHistorySearch] = useState("")
  const [historyCategoryFilter, setHistoryCategoryFilter] =
    useState<"All" | "Malignant" | "Benign">("All")
  const [selectedHistoryItem, setSelectedHistoryItem] =
    useState<HistoryRecord | null>(null)
  const [isEditingNotes, setIsEditingNotes] = useState(false)
  const [notesDraft, setNotesDraft] = useState("")
  const [isSavingNotes, setIsSavingNotes] = useState(false)
  const [profilePhotoFile, setProfilePhotoFile] = useState<File | null>(null)
  const [profilePhotoPreview, setProfilePhotoPreview] = useState<string | null>(
    null,
  )

  // Doctor Profile State (Default doctor: dr. Marshanda)
  const [doctorProfile, setDoctorProfile] = useState<DoctorProfile>({
    name: "dr. Marshanda",
    title: "Sp.PA",
    sip: "446.1/1829/DS/2023",
    str: "31.2.1.100.2.19.087654",
    specialty: "Anatomic Pathology",
    institution: "Central Anatomic Pathology Laboratory",
    department: "Histopathology & Molecular Diagnostics Department",
    email: "marshanda@mwm.id",
    phone: "+62 812-3456-7890",
    avatarUrl: "",
    bio: "Anatomic pathologist focused on the microscopic examination of breast biopsies and verification of differential histopathologic diagnoses.",
  })

  const [editProfileForm, setEditProfileForm] = useState<DoctorProfile>({
    ...doctorProfile,
  })

  React.useEffect(() => {
    let active = true
    const loadDoctorData = async () => {
      const [
        { data: profile, error: profileError },
        { data: records, error: recordsError },
      ] = await Promise.all([
        supabase
          .from("user_profiles")
          .select(
            "profile, full_name, title, sip, str, contact_email, institution, specialty",
          )
          .eq("id", userId)
          .single(),
        supabase
          .from("exam_records")
          .select("*")
          .eq("user_id", userId)
          .order("created_at", { ascending: false }),
      ])
      if (!active) return
      if (profileError)
        showToast("Failed to Load Profile", profileError.message, "warning")
      if (profile) {
        const avatarPath = profile.profile?.avatarPath
        let avatarUrl = avatarPath ? profile.profile?.avatarUrl || "" : ""
        if (avatarPath) {
          const { data: avatar, error: avatarError } = await supabase.storage
            .from("clinical-images")
            .createSignedUrl(avatarPath, 3600)
          if (avatarError)
            showToast(
              "Failed to Load Profile Photo",
              avatarError.message,
              "warning",
            )
          else avatarUrl = avatar.signedUrl
        }
        if (!active) return
        const savedProfile = {
          ...profile.profile,
          avatarPath,
          avatarUrl,
          name: profile.profile?.name || profile.full_name,
          title: profile.profile?.title || profile.title,
          sip: profile.profile?.sip || profile.sip,
          str: profile.profile?.str || profile.str,
          email: profile.profile?.email || profile.contact_email,
          institution: profile.profile?.institution || profile.institution,
          specialty: profile.profile?.specialty || profile.specialty,
        }
        setDoctorProfile((current) => ({ ...current, ...savedProfile }))
        setEditProfileForm((current) => ({ ...current, ...savedProfile }))
      }
      if (recordsError) {
        showToast("Failed to Load History", recordsError.message, "warning")
        return
      }
      const loadedRecords = await Promise.all(
        (records ?? []).map(async (record) => {
          const { data: image } = await supabase.storage
            .from("clinical-images")
            .createSignedUrl(record.image_path, 3600)
          return {
            id: record.scan_id,
            patientName: record.patient_name,
            medicalRecordNo: record.medical_record_no,
            sampleName: record.sample_name,
            timestamp: new Date(record.created_at).toLocaleString("en-US"),
            predictedSubtype: record.predicted_subtype,
            predictedCategory: record.predicted_category,
            confidence: Number(record.confidence),
            magnification: record.magnification,
            modelUsed: record.model_used,
            imageUrl: image?.signedUrl,
            geminiExplanation: record.gemini_explanation,
            doctorNotes: record.doctor_notes,
            status: record.status,
            isRead: record.is_read !== false,
          } as HistoryRecord
        }),
      )
      setHistoryList(loadedRecords)
    }
    void loadDoctorData()
    return () => {
      active = false
    }
  }, [showToast, userId])

  // Add new examination to history
  const handleSaveToHistory = (record: HistoryRecord) => {
    setHistoryList((prev) => [
      { ...record, isRead: false },
      ...prev.filter((item) => item.id !== record.id),
    ])
  }

  const handleOpenHistory = async () => {
    setActiveTab("history")
    const unreadRecords = historyList.filter((item) => !item.isRead)
    if (unreadRecords.length === 0) return

    setHistoryList((prev) => prev.map((item) => ({ ...item, isRead: true })))
    const { error } = await supabase
      .from("exam_records")
      .update({ is_read: true })
      .eq("user_id", userId)
      .eq("is_read", false)
    if (error) {
      showToast("Failed to Update History Status", error.message, "warning")
      return
    }
  }

  React.useEffect(() => {
    if (!profilePhotoFile) {
      setProfilePhotoPreview(null)
      return
    }
    const previewUrl = URL.createObjectURL(profilePhotoFile)
    setProfilePhotoPreview(previewUrl)
    return () => URL.revokeObjectURL(previewUrl)
  }, [profilePhotoFile])

  const handleDeleteHistory = async (id: string) => {
    const { data: record } = await supabase
      .from("exam_records")
      .select("image_path")
      .eq("scan_id", id)
      .eq("user_id", userId)
      .maybeSingle()
    const { error } = await supabase
      .from("exam_records")
      .delete()
      .eq("scan_id", id)
      .eq("user_id", userId)
    if (error) {
      showToast("Failed to Delete History", error.message, "warning")
      return
    }
    if (record?.image_path)
      await supabase.storage.from("clinical-images").remove([record.image_path])
    setHistoryList((prev) => prev.filter((item) => item.id !== id))
    if (selectedHistoryItem?.id === id) {
      setSelectedHistoryItem(null)
    }
    showToast(
      "History Deleted",
      "The examination record has been deleted.",
      "info",
    )
  }

  // Reset note editing whenever the history detail is opened or closed.
  React.useEffect(() => {
    setIsEditingNotes(false)
    setNotesDraft(selectedHistoryItem?.doctorNotes ?? "")
  }, [selectedHistoryItem?.id])

  const handleSaveHistoryNotes = async () => {
    if (!selectedHistoryItem) return
    const notes = notesDraft.trim()
    setIsSavingNotes(true)
    const { error } = await supabase
      .from("exam_records")
      .update({ doctor_notes: notes })
      .eq("scan_id", selectedHistoryItem.id)
      .eq("user_id", userId)
    setIsSavingNotes(false)
    if (error) {
      showToast("Failed to Save Note", error.message, "warning")
      return
    }
    setHistoryList((prev) =>
      prev.map((item) =>
        item.id === selectedHistoryItem.id
          ? { ...item, doctorNotes: notes }
          : item,
      ),
    )
    setSelectedHistoryItem({ ...selectedHistoryItem, doctorNotes: notes })
    setIsEditingNotes(false)
    showToast(
      "Note Updated",
      "The doctor's note has been saved to the examination history.",
      "success",
    )
  }

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault()
    let uploadedAvatarPath: string | undefined
    let avatarPath = editProfileForm.avatarPath
    let avatarUrl = editProfileForm.avatarUrl

    if (profilePhotoFile) {
      const extension =
        profilePhotoFile.type === "image/jpeg"
          ? "jpg"
          : profilePhotoFile.type.split("/")[1]
      uploadedAvatarPath = `${userId}/profile/${crypto.randomUUID()}.${extension}`
      const { error: uploadError } = await supabase.storage
        .from("clinical-images")
        .upload(uploadedAvatarPath, profilePhotoFile, {
          contentType: profilePhotoFile.type,
          upsert: false,
        })
      if (uploadError) {
        showToast("Failed to Upload Profile Photo", uploadError.message, "warning")
        return
      }
      const { data: avatar, error: avatarError } = await supabase.storage
        .from("clinical-images")
        .createSignedUrl(uploadedAvatarPath, 3600)
      if (avatarError) {
        const { error: cleanupError } = await supabase.storage
          .from("clinical-images")
          .remove([uploadedAvatarPath])
        const message = cleanupError
          ? `${avatarError.message} The uploaded file could not be cleaned up: ${cleanupError.message}`
          : avatarError.message
        showToast("Failed to Load Profile Photo", message, "warning")
        return
      }
      avatarPath = uploadedAvatarPath
      avatarUrl = avatar.signedUrl
    }

    const profileToSave = { ...editProfileForm, avatarPath, avatarUrl }
    const { error } = await supabase
      .from("user_profiles")
      .update({
        full_name: editProfileForm.name,
        title: editProfileForm.title,
        sip: editProfileForm.sip,
        str: editProfileForm.str,
        contact_email: editProfileForm.email,
        institution: editProfileForm.institution,
        specialty: editProfileForm.specialty,
        profile: profileToSave,
      })
      .eq("id", userId)
    if (error) {
      let message = error.message
      if (uploadedAvatarPath) {
        const { error: cleanupError } = await supabase.storage
          .from("clinical-images")
          .remove([uploadedAvatarPath])
        if (cleanupError)
          message += ` The new photo file could not be cleaned up: ${cleanupError.message}`
      }
      showToast("Failed to Save Profile", message, "warning")
      return
    }
    const previousAvatarPath = doctorProfile.avatarPath
    setDoctorProfile(profileToSave)
    setEditProfileForm(profileToSave)
    setProfilePhotoFile(null)
    let saveMessage = "Doctor profile information updated successfully."
    if (uploadedAvatarPath && previousAvatarPath) {
      const { error: removeError } = await supabase.storage
        .from("clinical-images")
        .remove([previousAvatarPath])
      if (removeError) {
        saveMessage += ` The previous photo could not be deleted: ${removeError.message}`
      }
    }
    showToast("Profile Saved", saveMessage, "success")
  }

  // Filtered History
  const filteredHistory = historyList.filter((item) => {
    const matchesSearch =
      item.patientName.toLowerCase().includes(historySearch.toLowerCase()) ||
      item.medicalRecordNo
        .toLowerCase()
        .includes(historySearch.toLowerCase()) ||
      item.predictedSubtype
        .toLowerCase()
        .includes(historySearch.toLowerCase()) ||
      item.sampleName.toLowerCase().includes(historySearch.toLowerCase()) ||
      item.id.toLowerCase().includes(historySearch.toLowerCase())

    const matchesCategory =
      historyCategoryFilter === "All" ||
      (historyCategoryFilter === "Malignant" &&
        item.predictedCategory.includes("Malignant")) ||
      (historyCategoryFilter === "Benign" &&
        item.predictedCategory.includes("Benign"))

    return matchesSearch && matchesCategory
  })

  const malignantCount = historyList.filter((h) =>
    h.predictedCategory.includes("Malignant"),
  ).length
  const benignCount = historyList.filter((h) =>
    h.predictedCategory.includes("Benign"),
  ).length

  return (
    <div className="min-h-screen bg-[#fdf6f8] text-[#36212b] flex app-canvas">
      {/* SIDEBAR NAVIGATION (Desktop - Soft Pink Palette) */}
      <aside className="hidden lg:flex w-64 flex-col justify-between border-r border-[#f4d7e1] bg-white/85 backdrop-blur-xl p-5 sticky top-0 h-screen shrink-0 z-30">
        <div className="space-y-6">
          {/* Logo & App Brand */}
          <div className="flex items-center gap-3 px-1">
            <RibbonIcon className="h-10 w-10 text-[#d84679] shrink-0" />
            <div className="min-w-0">
              <h1 className="font-display text-base font-bold tracking-tight text-[#36212b] leading-tight truncate">
                Breast Cancer
              </h1>
              <span className="text-[9px] font-bold text-[#b48296] tracking-wider uppercase block mt-0.5 truncate">
                CAD HISTOPATOLOGI
              </span>
            </div>
          </div>

          {/* Navigation: MENU UTAMA (Tanpa Asisten AI, Asisten AI baru ada setelah hasil prediksi) */}
          <div className="space-y-1">
            <p className="px-3 text-[10px] font-bold tracking-wider text-[#b48296] uppercase">
              MENU UTAMA
            </p>

            {/* Dashboard */}
            <button
              onClick={() => setActiveTab("dashboard")}
              className={`w-full flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-xs font-bold transition text-left nav-item cursor-pointer ${
                activeTab === "dashboard"
                  ? "bg-[#faedf2] text-[#be3568] is-active"
                  : "text-[#6d4e5d] hover:bg-[#fff2f6] hover:text-[#be3568]"
              }`}
            >
              <GridIcon className="h-4 w-4" />
              <span>Dashboard</span>
            </button>

            {/* Unggah Citra */}
            <button
              onClick={() => setActiveTab("cad")}
              className={`w-full flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-xs font-bold transition text-left nav-item cursor-pointer ${
                activeTab === "cad"
                  ? "bg-[#faedf2] text-[#be3568] is-active"
                  : "text-[#6d4e5d] hover:bg-[#fff2f6] hover:text-[#be3568]"
              }`}
            >
              <UploadIcon className="h-4 w-4" />
              <span>Upload Image</span>
            </button>

            {/* Riwayat */}
            <button
              onClick={() => void handleOpenHistory()}
              className={`w-full flex items-center justify-between rounded-xl px-3.5 py-2.5 text-xs font-bold transition text-left nav-item cursor-pointer ${
                activeTab === "history"
                  ? "bg-[#faedf2] text-[#be3568] is-active"
                  : "text-[#6d4e5d] hover:bg-[#fff2f6] hover:text-[#be3568]"
              }`}
            >
              <div className="flex items-center gap-3">
                <HistoryIcon className="h-4 w-4" />
                <span>History</span>
              </div>
              {historyList.some((item) => !item.isRead) && (
                <HeartIcon className="h-4 w-4 fill-[#d84679] text-[#d84679] heartbeat" />
              )}
            </button>
          </div>

          {/* Navigation: AKUN */}
          <div className="space-y-1 pt-2">
            <p className="px-3 text-[10px] font-bold tracking-wider text-[#b48296] uppercase">
              AKUN
            </p>

            <button
              onClick={() => setActiveTab("profile")}
              className={`w-full flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-xs font-bold transition text-left nav-item cursor-pointer ${
                activeTab === "profile"
                  ? "bg-[#faedf2] text-[#be3568] is-active"
                  : "text-[#6d4e5d] hover:bg-[#fff2f6] hover:text-[#be3568]"
              }`}
            >
              <UserIcon className="h-4 w-4" />
              <span>Profile</span>
            </button>

            <button
              onClick={onLogout}
              className="w-full flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-xs font-bold text-[#6d4e5d] hover:bg-rose-50 hover:text-rose-700 transition text-left cursor-pointer"
            >
              <LogoutIcon className="h-4 w-4" />
              <span>Sign Out</span>
            </button>
          </div>
        </div>

        {/* User Card at Bottom */}
        <div
          onClick={() => setActiveTab("profile")}
          className="cursor-pointer rounded-2xl border border-[#f4d7e1] bg-white p-2.5 flex items-center justify-between hover:border-[#d84679] hover:bg-[#fdf6f8] transition shadow-xs"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            {doctorProfile.avatarPath && doctorProfile.avatarUrl ? (
              <img
                src={doctorProfile.avatarUrl}
                alt={doctorProfile.name}
                className="h-9 w-9 rounded-full object-cover shrink-0 border border-[#f4cddb]"
              />
            ) : (
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[#f4cddb] bg-[#faedf2] text-[#d84679]">
                <HeartIcon className="h-4 w-4" />
              </div>
            )}
            <div className="min-w-0">
              <h4 className="text-xs font-bold text-[#36212b] truncate">
                {doctorProfile.name}
              </h4>
              <p className="text-[10px] text-[#8e6878] truncate">
                {doctorProfile.specialty}
              </p>
            </div>
          </div>
        </div>
      </aside>

      {/* MOBILE HEADER */}
      <div className="lg:hidden fixed top-0 inset-x-0 z-40 bg-white/85 backdrop-blur-xl border-b border-[#f4d7e1] px-4 py-3 flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <RibbonIcon className="h-8 w-8 text-[#d84679]" />
          <div>
            <span className="font-display font-bold text-sm text-[#36212b]">
              Breast Cancer
            </span>
            <span className="text-[8px] font-bold text-[#b48296] block tracking-wider uppercase">
              SISTEM CAD
            </span>
          </div>
        </div>

        <button
          onClick={() => setIsMobileMenuOpen(!isMobileMenuOpen)}
          className="p-2 rounded-xl border border-[#f4d7e1] text-[#6d4e5d] hover:bg-[#faedf2]"
        >
          {isMobileMenuOpen ? (
            <XIcon className="h-5 w-5" />
          ) : (
            <GridIcon className="h-5 w-5" />
          )}
        </button>
      </div>

      {/* MOBILE DRAWER */}
      {isMobileMenuOpen && (
        <div className="lg:hidden fixed inset-0 z-50 bg-[#2a1520]/40 backdrop-blur-sm flex modal-backdrop">
          <div className="w-64 bg-white h-full p-5 flex flex-col justify-between shadow-xl drawer-panel">
            <div className="space-y-4">
              <div className="flex items-center justify-between pb-3 border-b border-[#f4d7e1]">
                <div className="flex items-center gap-2">
                  <RibbonIcon className="h-8 w-8 text-[#d84679]" />
                  <span className="font-bold text-xs text-[#36212b]">
                    Breast Cancer
                  </span>
                </div>
                <button onClick={() => setIsMobileMenuOpen(false)}>
                  <XIcon className="h-5 w-5 text-slate-500" />
                </button>
              </div>

              <div className="space-y-1">
                <button
                  onClick={() => {
                    setActiveTab("dashboard")
                    setIsMobileMenuOpen(false)
                  }}
                  className={`w-full flex items-center gap-3 rounded-xl px-3 py-2 text-xs font-bold nav-item ${
                    activeTab === "dashboard"
                      ? "bg-[#faedf2] text-[#be3568] is-active"
                      : "text-[#6d4e5d]"
                  }`}
                >
                  <GridIcon className="h-4 w-4" />
                  <span>Dashboard</span>
                </button>
                <button
                  onClick={() => {
                    setActiveTab("cad")
                    setIsMobileMenuOpen(false)
                  }}
                  className={`w-full flex items-center gap-3 rounded-xl px-3 py-2 text-xs font-bold nav-item ${
                    activeTab === "cad"
                      ? "bg-[#faedf2] text-[#be3568] is-active"
                      : "text-[#6d4e5d]"
                  }`}
                >
                  <UploadIcon className="h-4 w-4" />
                  <span>Upload Image</span>
                </button>
                <button
                  onClick={() => {
                    void handleOpenHistory()
                    setIsMobileMenuOpen(false)
                  }}
                  className={`w-full flex items-center gap-3 rounded-xl px-3 py-2 text-xs font-bold nav-item ${
                    activeTab === "history"
                      ? "bg-[#faedf2] text-[#be3568] is-active"
                      : "text-[#6d4e5d]"
                  }`}
                >
                  <HistoryIcon className="h-4 w-4" />
                  <span>History</span>
                  {historyList.some((item) => !item.isRead) && (
                    <HeartIcon className="ml-auto h-4 w-4 fill-[#d84679] text-[#d84679] heartbeat" />
                  )}
                </button>
                <button
                  onClick={() => {
                    setActiveTab("profile")
                    setIsMobileMenuOpen(false)
                  }}
                  className={`w-full flex items-center gap-3 rounded-xl px-3 py-2 text-xs font-bold nav-item ${
                    activeTab === "profile"
                      ? "bg-[#faedf2] text-[#be3568] is-active"
                      : "text-[#6d4e5d]"
                  }`}
                >
                  <UserIcon className="h-4 w-4" />
                  <span>Profile</span>
                </button>
              </div>
            </div>

            <button
              onClick={onLogout}
              className="w-full flex items-center gap-2 rounded-xl bg-rose-50 p-2.5 text-xs font-bold text-rose-700"
            >
              <LogoutIcon className="h-4 w-4" />
              <span>Sign Out</span>
            </button>
          </div>
          <div className="flex-1" onClick={() => setIsMobileMenuOpen(false)} />
        </div>
      )}

      {/* MAIN CONTENT AREA */}
      <div className="flex-1 min-w-0 flex flex-col pt-16 lg:pt-0 relative z-10 dot-grid">
        <main className="flex-1 max-w-6xl w-full mx-auto p-4 sm:p-8">
          {/* TAB 1: DASHBOARD DOKTER */}
          {activeTab === "dashboard" && (
            <section className="space-y-6 page-enter">
              {/* Header Title */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#f4d7e1] pb-4">
                <div>
                  <h2 className="font-display text-2xl font-bold text-gradient">
                    Clinical Dashboard
                  </h2>
                  <p className="text-xs text-[#825c6e] mt-0.5">
                    Welcome, {doctorProfile.name}, {doctorProfile.title}{" "}
                    · Breast Tumor Diagnosis System
                  </p>
                </div>

                <button
                  onClick={() => setActiveTab("cad")}
                  className="inline-flex items-center gap-2 rounded-xl bg-[#be3568] px-4 py-2.5 text-xs font-bold text-white shadow-sm hover:bg-[#a62b58] transition cursor-pointer btn-primary"
                >
                  <UploadIcon className="h-4 w-4" />
                  <span>                  Upload New Image</span>
                </button>
              </div>

              {/* Banner edukasi beranimasi */}
              <div className="aurora relative grid items-center gap-6 overflow-hidden rounded-3xl p-6 text-white shadow-xl shadow-[#6e2947]/25 sm:p-8 lg:grid-cols-[1fr_1.05fr]">
                <div className="pointer-events-none absolute -left-20 -top-24 h-72 w-72 rounded-full bg-[#ff4fa3]/25 blur-3xl" />
                <div className="relative space-y-4 stagger">
                  <span className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/10 px-3 py-1 text-[11px] font-semibold text-[#fce7f3] backdrop-blur-sm">
                    <SparkleIcon className="h-3.5 w-3.5" />
                    Breast Histopathology CAD System
                  </span>
                  <h3 className="font-display text-2xl font-bold leading-snug sm:text-3xl text-gradient-light">
                    From gene mutations to microscopy image analysis
                  </h3>
                  <p className="max-w-md text-xs leading-relaxed text-white/75">
                    Understand the journey from genetic changes to breast
                    tissue, then let the CAD system help you review H&amp;E
                    images with eight-subtype classification and Grad-CAM
                    highlights.
                  </p>
                  <div className="flex flex-wrap gap-2 text-[11px] font-semibold">
                    {[
                      "8 Tumor Subtypes",
                      "Grad-CAM Map",
                      "Clinical AI Assistant",
                    ].map((label) => (
                      <span
                        key={label}
                        className="rounded-full bg-white/10 px-3 py-1 ring-1 ring-white/15 transition hover:-translate-y-0.5 hover:bg-white/20"
                      >
                        {label}
                      </span>
                    ))}
                  </div>
                </div>
                <BiologyStory className="relative w-full" />
              </div>

              {/* Stat Cards (NO mention of model architecture) */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 stagger">
                <div className="rounded-2xl border border-[#f4d7e1] bg-white p-4 shadow-2xs spot stat-card">
                  <span className="text-[10px] uppercase font-bold tracking-wider text-[#9f7587] block">
                    Images Uploaded
                  </span>
                  <p className="font-display text-2xl font-bold text-[#36212b] mt-1">
                    <CountUp value={historyList.length} />
                  </p>
                  <span className="text-[10px] text-[#9f7587] mt-0.5 block">
                    Active examination sessions
                  </span>
                </div>

                <div className="rounded-2xl border border-[#f4d7e1] bg-white p-4 shadow-2xs spot stat-card">
                  <span className="text-[10px] uppercase font-bold tracking-wider text-rose-600 block">
                    Malignant Cases
                  </span>
                  <p className="font-display text-2xl font-bold text-rose-700 mt-1">
                    <CountUp value={malignantCount} />
                  </p>
                  <span className="text-[10px] text-[#9f7587] mt-0.5 block">
                    DC, LC, MC, PC
                  </span>
                </div>

                <div className="rounded-2xl border border-[#f4d7e1] bg-white p-4 shadow-2xs spot stat-card">
                  <span className="text-[10px] uppercase font-bold tracking-wider text-emerald-600 block">
                    Benign Cases
                  </span>
                  <p className="font-display text-2xl font-bold text-emerald-700 mt-1">
                    <CountUp value={benignCount} />
                  </p>
                  <span className="text-[10px] text-[#9f7587] mt-0.5 block">
                    A, F, PT, TA
                  </span>
                </div>
              </div>

              {/* Workflow Cards */}
              <div className="rounded-3xl border border-[#f4d7e1] bg-white p-6 shadow-2xs spot card-glow space-y-4">
                <h3 className="font-display text-base font-bold text-[#36212b]">
                  Histopathology Examination Workflow
                </h3>
                <div className="grid sm:grid-cols-3 gap-4 text-xs stagger">
                  <div className="group rounded-2xl bg-[#fffafb] p-4 border border-[#f7e4eb] space-y-2 lift">
                    <div className="flex h-7 w-7 items-center justify-center rounded-xl bg-[#faedf2] text-[#be3568] font-bold text-xs transition duration-500 group-hover:rotate-[360deg] group-hover:bg-[#be3568] group-hover:text-white">
                      1
                    </div>
                    <h4 className="font-bold text-[#36212b]">Upload Image</h4>
                    <p className="text-[#6d4e5d] leading-relaxed">
                      Upload a breast tissue microscopy image
                      (PNG/JPG) and set the microscope magnification.
                    </p>
                  </div>

                  <div className="group rounded-2xl bg-[#fffafb] p-4 border border-[#f7e4eb] space-y-2 lift">
                    <div className="flex h-7 w-7 items-center justify-center rounded-xl bg-[#faedf2] text-[#be3568] font-bold text-xs transition duration-500 group-hover:rotate-[360deg] group-hover:bg-[#be3568] group-hover:text-white">
                      2
                    </div>
                    <h4 className="font-bold text-[#36212b]">
                      Prediction & Focus Map
                    </h4>
                    <p className="text-[#6d4e5d] leading-relaxed">
                      The system performs eight tumor-subtype classification
                      and provides a Grad-CAM cellular focus map.
                    </p>
                  </div>

                  <div className="group rounded-2xl bg-[#fffafb] p-4 border border-[#f7e4eb] space-y-2 lift">
                    <div className="flex h-7 w-7 items-center justify-center rounded-xl bg-[#faedf2] text-[#be3568] font-bold text-xs transition duration-500 group-hover:rotate-[360deg] group-hover:bg-[#be3568] group-hover:text-white">
                      3
                    </div>
                    <h4 className="font-bold text-[#36212b]">
                      Verification & AI Consultation
                    </h4>
                    <p className="text-[#6d4e5d] leading-relaxed">
                      Physicians can consult the AI Assistant about
                      prediction findings and save notes to History.
                    </p>
                  </div>
                </div>
              </div>

              {/* Recent History on Dashboard */}
              <div className="rounded-3xl border border-[#f4d7e1] bg-white p-6 shadow-2xs spot card-glow space-y-4">
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="font-display text-base font-bold text-[#36212b]">
                      Recent Image History
                    </h3>
                    <p className="text-xs text-[#825c6e]">
                      Histopathology examinations you recently saved.
                    </p>
                  </div>
                  {historyList.length > 0 && (
                    <button
                      onClick={() => void handleOpenHistory()}
                      className="text-xs font-bold text-[#be3568] hover:underline cursor-pointer link-arrow"
                    >
                      View Full History →
                    </button>
                  )}
                </div>

                {historyList.length === 0 ? (
                  <div className="rounded-2xl bg-[#fffafb] p-8 text-center border border-[#f7e4eb]">
                    <p className="text-xs text-[#825c6e]">
                      No images have been uploaded. Click below to begin
                      your first examination.
                    </p>
                    <button
                      onClick={() => setActiveTab("cad")}
                      className="mt-3 inline-flex items-center gap-1.5 rounded-xl bg-[#be3568] px-4 py-2 text-xs font-bold text-white hover:bg-[#a62b58] transition shadow-xs cursor-pointer btn-primary"
                    >
                      <UploadIcon className="h-3.5 w-3.5" />
                      <span>Upload Histopathology Image</span>
                    </button>
                  </div>
                ) : (
                  <div className="grid sm:grid-cols-2 gap-3 stagger">
                    {historyList.slice(0, 4).map((item) => (
                      <div
                        key={item.id}
                        onClick={() => setSelectedHistoryItem(item)}
                        className="cursor-pointer rounded-2xl border border-[#f4d7e1] bg-[#fffafb] p-3.5 hover:border-[#be3568] transition space-y-2 lift"
                      >
                        <div className="flex items-start justify-between">
                          <div>
                            <p className="font-bold text-xs text-[#36212b]">
                              {item.patientName}
                            </p>
                            <span className="text-[10px] text-[#8e6878]">
                              {item.medicalRecordNo} · {item.timestamp}
                            </span>
                          </div>
                          <span
                            className={`rounded-full px-2 py-0.5 text-[9px] font-bold ${
                              item.predictedCategory.includes("Malignant")
                                ? "bg-red-50 text-red-700 border border-red-200"
                                : "bg-emerald-50 text-emerald-700 border border-emerald-200"
                            }`}
                          >
                            {item.predictedCategory.includes("Malignant")
                              ? "Malignant"
                              : "Benign"}
                          </span>
                        </div>
                        <p className="text-xs font-bold text-[#be3568] truncate">
                          {item.predictedSubtype} ({item.confidence}%)
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </section>
          )}

          {/* TAB 2: UNGGAH CITRA (CAD) */}
          {activeTab === "cad" && (
            <AIDiagnosticView
              userId={userId}
              showToast={showToast}
              onOpenChatbot={(sample) => {
                setActiveChatSample(sample)
                setIsChatbotOpen(true)
              }}
              onSaveToHistory={handleSaveToHistory}
            />
          )}

          {/* TAB 3: RIWAYAT (HISTORY) */}
          {activeTab === "history" && (
            <section className="space-y-6 page-enter">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[#f4d7e1] pb-4">
                <div>
                  <h2 className="font-display text-2xl font-bold text-[#36212b]">
                    Image & Examination History
                  </h2>
                  <p className="text-xs text-[#825c6e] mt-1">
                    All uploaded histopathology images with
                    eight-subtype prediction results.
                  </p>
                </div>

                <button
                  onClick={() => setActiveTab("cad")}
                  className="flex items-center gap-1.5 rounded-xl bg-[#be3568] px-4 py-2 text-xs font-bold text-white hover:bg-[#a62b58] transition shadow-xs cursor-pointer btn-primary"
                >
                  <UploadIcon className="h-4 w-4" />
                  <span>Upload New Image</span>
                </button>
              </div>

              {/* Filter & Search Bar */}
              <div className="flex flex-col sm:flex-row items-center justify-between gap-3 bg-white p-3.5 rounded-2xl border border-[#f4d7e1] shadow-2xs">
                <div className="relative w-full sm:w-72">
                  <SearchIcon className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-[#a67c8e]" />
                  <input
                    type="text"
                    value={historySearch}
                    onChange={(e) => setHistorySearch(e.target.value)}
                    placeholder="Search patient, medical record number, or subtype..."
                    className="w-full rounded-xl border border-[#f4d7e1] bg-[#fdf6f8] pl-9 pr-3.5 py-2 text-xs text-[#36212b] outline-none focus:border-[#be3568] input-fx"
                  />
                </div>

                <div className="flex items-center gap-2 w-full sm:w-auto">
                  <span className="text-xs font-bold text-[#825c6e] hidden sm:inline">
                    Category:
                  </span>
                  {(["All", "Malignant", "Benign"] as const).map((cat) => (
                    <button
                      key={cat}
                      onClick={() => setHistoryCategoryFilter(cat)}
                      className={`rounded-xl px-3 py-1.5 text-xs font-bold transition cursor-pointer chip ${
                        historyCategoryFilter === cat
                          ? "bg-[#be3568] text-white is-active"
                          : "bg-[#faedf2] text-[#825c6e] hover:bg-[#f6dbe6]"
                      }`}
                    >
                      {cat}
                    </button>
                  ))}
                </div>
              </div>

              {/* History Content */}
              {historyList.length === 0 ? (
                <div className="rounded-3xl border border-dashed border-[#e6bccb] bg-white p-12 text-center space-y-4">
                  <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-[#faedf2] text-[#be3568] upload-icon">
                    <HistoryIcon className="h-8 w-8" />
                  </div>
                  <div className="max-w-md mx-auto">
                    <h3 className="font-display text-lg font-bold text-[#36212b]">
                      No Uploaded Image History
                    </h3>
                    <p className="text-xs text-[#825c6e] mt-1.5 leading-relaxed">
                      Every microscopy image you upload and save from the
                      <strong> Upload Image </strong> menu will be recorded
                      automatically here.
                    </p>
                  </div>
                  <button
                    onClick={() => setActiveTab("cad")}
                    className="inline-flex items-center gap-2 rounded-xl bg-[#be3568] px-4 py-2.5 text-xs font-bold text-white hover:bg-[#a62b58] transition shadow-xs cursor-pointer btn-primary"
                  >
                    <UploadIcon className="h-4 w-4" />
                    <span>Start Uploading an Image</span>
                  </button>
                </div>
              ) : filteredHistory.length === 0 ? (
                <div className="rounded-2xl bg-white p-8 text-center text-xs text-[#825c6e] border border-[#f4d7e1]">
                  No history records match the search keywords.
                </div>
              ) : (
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 stagger">
                  {filteredHistory.map((item) => {
                    const isMalignant =
                      item.predictedCategory.includes("Malignant")
                    return (
                      <div
                        key={item.id}
                        className="group relative rounded-2xl border border-[#f4d7e1] bg-white p-4 shadow-2xs spot stat-card hover:border-[#be3568] transition space-y-3"
                      >
                        {/* Thumbnail & Patient Header */}
                        <div className="flex gap-3 items-start">
                          {item.imageUrl ? (
                            <div className="img-zoom h-16 w-16 rounded-xl border border-[#f4d7e1] shrink-0">
                              <img
                                src={item.imageUrl}
                                alt={item.sampleName}
                                className="h-full w-full object-cover"
                              />
                            </div>
                          ) : (
                            <div className="h-16 w-16 rounded-xl bg-[#faedf2] flex items-center justify-center text-[#be3568] shrink-0">
                              <ScanIcon className="h-6 w-6" />
                            </div>
                          )}
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center justify-between gap-1">
                              <span className="font-mono text-[9px] font-bold text-[#a67c8e] block truncate">
                                {item.id}
                              </span>
                              <span
                                className={`rounded-full px-2 py-0.2 text-[9px] font-bold shrink-0 ${
                                  isMalignant
                                    ? "bg-red-50 text-red-700 border border-red-200"
                                    : "bg-emerald-50 text-emerald-700 border border-emerald-200"
                                }`}
                              >
                                {isMalignant ? "Malignant" : "Benign"}
                              </span>
                            </div>
                            <h4 className="font-bold text-xs text-[#36212b] truncate mt-0.5">
                              {item.patientName}
                            </h4>
                            <p className="text-[10px] text-[#825c6e] truncate">
                              RM: <strong>{item.medicalRecordNo}</strong>
                              {item.magnification !== "Not specified" && (
                                <> · {item.magnification}</>
                              )}
                            </p>
                            <span className="text-[9px] text-[#a67c8e] block mt-0.5">
                              {item.timestamp}
                            </span>
                          </div>
                        </div>

                        {/* Result Box */}
                        <div className="rounded-xl bg-[#fffafb] p-2.5 border border-[#f7e4eb] text-xs space-y-1">
                          <div className="flex justify-between items-center">
                            <span className="text-[10px] font-semibold text-[#825c6e]">
                              Subtype:
                            </span>
                            <span className="font-bold text-[#be3568]">
                              {item.confidence}%
                            </span>
                          </div>
                          <p className="font-bold text-xs text-[#36212b] truncate">
                            {item.predictedSubtype}
                          </p>
                        </div>

                        {/* Doctor Notes Preview */}
                        {item.doctorNotes && (
                          <p className="text-[10px] text-[#704859] line-clamp-2 bg-amber-50/70 p-2 rounded-lg border border-amber-200/50 italic">
                            "{item.doctorNotes}"
                          </p>
                        )}

                        {/* Actions */}
                        <div className="flex items-center justify-between pt-1 border-t border-[#f7e4eb]">
                          <button
                            onClick={() => setSelectedHistoryItem(item)}
                            className="text-xs font-bold text-[#be3568] hover:underline cursor-pointer link-arrow"
                          >
                            View Details & Image →
                          </button>

                          <button
                            onClick={() => handleDeleteHistory(item.id)}
                            className="p-1.5 text-[#a67c8e] hover:text-red-600 rounded-lg hover:bg-red-50 transition cursor-pointer"
                            title="Delete History"
                          >
                            <TrashIcon className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    )
                  })}
                </div>
              )}
            </section>
          )}

          {/* TAB 4: PROFIL DOKTER */}
          {activeTab === "profile" && (
            <section className="space-y-6 page-enter">
              <div className="border-b border-[#f4d7e1] pb-4">
                <h2 className="font-display text-2xl font-bold text-[#36212b]">
                  Specialist Doctor Profile
                </h2>
                <p className="text-xs text-[#825c6e] mt-1">
                  Kredensial tenaga medis dan data verifikator hasil analisis
                  histopatologi payudara.
                </p>
              </div>

              <div className="grid gap-6 lg:grid-cols-[1fr_1.4fr] stagger">
                {/* Doctor Identity Card */}
                <div className="rounded-3xl border border-[#f4d7e1] bg-white p-6 shadow-2xs spot card-glow space-y-5">
                  <div className="flex flex-col items-center text-center space-y-3">
                    <div className="relative">
                      {profilePhotoPreview || editProfileForm.avatarPath ? (
                        <img
                          src={profilePhotoPreview || editProfileForm.avatarUrl}
                          alt={doctorProfile.name}
                          className="h-28 w-28 rounded-full object-cover border-4 border-[#faedf2] shadow-lg shadow-[#be3568]/20 transition duration-500 hover:scale-105"
                        />
                      ) : (
                        <div className="flex h-28 w-28 items-center justify-center rounded-full border-4 border-[#faedf2] bg-[#faedf2] text-[#d84679] shadow-lg shadow-[#be3568]/20">
                          <HeartIcon className="h-12 w-12 heartbeat" />
                        </div>
                      )}
                      <span
                        className="absolute bottom-1 right-1 h-5 w-5 rounded-full bg-emerald-500 border-2 border-white pulse-dot-green"
                        title="Active Account"
                      />
                    </div>
                    <label className="inline-flex cursor-pointer items-center rounded-xl border border-[#f4d7e1] bg-white px-3.5 py-2 text-xs font-bold text-[#be3568] transition hover:bg-[#faedf2] hover:-translate-y-0.5 hover:shadow-md hover:shadow-[#be3568]/10">
                      Change Profile Photo
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        className="sr-only"
                        onChange={(event) => {
                          const file = event.currentTarget.files?.[0]
                          if (!file) return
                          if (
                            !["image/png", "image/jpeg", "image/webp"].includes(
                              file.type,
                            ) ||
                            file.size > 10 * 1024 * 1024
                          ) {
                            showToast(
                              "Invalid Photo",
                              "Use PNG, JPG, or WebP with a maximum size of 10 MB.",
                              "warning",
                            )
                            event.currentTarget.value = ""
                            return
                          }
                          setProfilePhotoFile(file)
                          event.currentTarget.value = ""
                        }}
                      />
                    </label>
                    <p className="text-[10px] text-[#8e6878]">
                      PNG, JPG, or WebP · Maximum 10 MB
                    </p>

                    <div>
                      <h3 className="font-display text-xl font-bold text-[#36212b]">
                        {doctorProfile.name}, {doctorProfile.title}
                      </h3>
                      <p className="text-xs font-semibold text-[#be3568] mt-0.5">
                        {doctorProfile.specialty}
                      </p>
                      <span className="inline-block mt-2 rounded-full bg-emerald-50 px-3 py-1 text-[11px] font-bold text-emerald-700 border border-emerald-200">
                        ✓ Verified Medical Professional
                      </span>
                    </div>
                  </div>

                  <div className="rounded-2xl bg-[#fffafb] p-4 border border-[#f7e4eb] space-y-2.5 text-xs">
                    <div className="flex justify-between">
                      <span className="text-[#825c6e]">SIP Number:</span>
                      <span className="font-bold font-mono text-[#36212b]">
                        {doctorProfile.sip}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-[#825c6e]">STR Number:</span>
                      <span className="font-bold font-mono text-[#36212b]">
                        {doctorProfile.str}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-[#825c6e]">Institution:</span>
                      <span className="font-bold text-[#36212b] text-right">
                        {doctorProfile.institution}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-[#825c6e]">Email:</span>
                      <span className="font-bold text-[#36212b]">
                        {doctorProfile.email}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-[#825c6e]">Phone:</span>
                      <span className="font-bold text-[#36212b]">
                        {doctorProfile.phone}
                      </span>
                    </div>
                  </div>

                  {doctorProfile.bio && (
                    <div className="space-y-1">
                      <span className="text-[11px] font-bold text-[#825c6e] uppercase block">
                        Clinical Notes:
                      </span>
                      <p className="text-xs text-[#6d4e5d] leading-relaxed bg-[#fffafb] p-3 rounded-xl border border-[#f7e4eb]">
                        {doctorProfile.bio}
                      </p>
                    </div>
                  )}
                </div>

                {/* Edit Profile Form */}
                <div className="rounded-3xl border border-[#f4d7e1] bg-white p-6 shadow-2xs spot card-glow">
                  <h3 className="font-display text-lg font-bold text-[#36212b] mb-1">
                    Edit Profile Information
                  </h3>
                  <p className="text-xs text-[#825c6e] mb-5">
                    Update the name, license, institution, and contact details
                    displayed in verification results.
                  </p>

                  <form
                    onSubmit={handleSaveProfile}
                    className="space-y-4 text-xs"
                  >
                    <div className="grid sm:grid-cols-2 gap-3.5">
                      <div>
                        <label className="block font-bold text-[#36212b] mb-1">
                          Doctor Name
                        </label>
                        <input
                          type="text"
                          value={editProfileForm.name}
                          onChange={(e) =>
                            setEditProfileForm({
                              ...editProfileForm,
                              name: e.target.value,
                            })
                          }
                          className="w-full rounded-xl border border-[#f4d7e1] bg-[#fffafb] px-3.5 py-2.5 text-xs text-[#36212b] outline-none focus:border-[#be3568] input-fx"
                          required
                        />
                      </div>
                      <div>
                        <label className="block font-bold text-[#36212b] mb-1">
                          Professional Title
                        </label>
                        <input
                          type="text"
                          value={editProfileForm.title}
                          onChange={(e) =>
                            setEditProfileForm({
                              ...editProfileForm,
                              title: e.target.value,
                            })
                          }
                          className="w-full rounded-xl border border-[#f4d7e1] bg-[#fffafb] px-3.5 py-2.5 text-xs text-[#36212b] outline-none focus:border-[#be3568] input-fx"
                        />
                      </div>
                    </div>

                    <div className="grid sm:grid-cols-2 gap-3.5">
                      <div>
                        <label className="block font-bold text-[#36212b] mb-1">
                          SIP Number
                        </label>
                        <input
                          type="text"
                          value={editProfileForm.sip}
                          onChange={(e) =>
                            setEditProfileForm({
                              ...editProfileForm,
                              sip: e.target.value,
                            })
                          }
                          className="w-full rounded-xl border border-[#f4d7e1] bg-[#fffafb] px-3.5 py-2.5 text-xs font-mono text-[#36212b] outline-none focus:border-[#be3568] input-fx"
                        />
                      </div>
                      <div>
                        <label className="block font-bold text-[#36212b] mb-1">
                          STR Number
                        </label>
                        <input
                          type="text"
                          value={editProfileForm.str}
                          onChange={(e) =>
                            setEditProfileForm({
                              ...editProfileForm,
                              str: e.target.value,
                            })
                          }
                          className="w-full rounded-xl border border-[#f4d7e1] bg-[#fffafb] px-3.5 py-2.5 text-xs font-mono text-[#36212b] outline-none focus:border-[#be3568] input-fx"
                        />
                      </div>
                    </div>

                    <div className="grid sm:grid-cols-2 gap-3.5">
                      <div>
                        <label className="block font-bold text-[#36212b] mb-1">
                          Specialty
                        </label>
                        <input
                          type="text"
                          value={editProfileForm.specialty}
                          onChange={(e) =>
                            setEditProfileForm({
                              ...editProfileForm,
                              specialty: e.target.value,
                            })
                          }
                          className="w-full rounded-xl border border-[#f4d7e1] bg-[#fffafb] px-3.5 py-2.5 text-xs text-[#36212b] outline-none focus:border-[#be3568] input-fx"
                        />
                      </div>
                      <div>
                        <label className="block font-bold text-[#36212b] mb-1">
                          Hospital / Laboratory
                        </label>
                        <input
                          type="text"
                          value={editProfileForm.institution}
                          onChange={(e) =>
                            setEditProfileForm({
                              ...editProfileForm,
                              institution: e.target.value,
                            })
                          }
                          className="w-full rounded-xl border border-[#f4d7e1] bg-[#fffafb] px-3.5 py-2.5 text-xs text-[#36212b] outline-none focus:border-[#be3568] input-fx"
                        />
                      </div>
                    </div>

                    <div className="grid sm:grid-cols-2 gap-3.5">
                      <div>
                        <label className="block font-bold text-[#36212b] mb-1">
                          Official Email
                        </label>
                        <input
                          type="email"
                          value={editProfileForm.email}
                          onChange={(e) =>
                            setEditProfileForm({
                              ...editProfileForm,
                              email: e.target.value,
                            })
                          }
                          className="w-full rounded-xl border border-[#f4d7e1] bg-[#fffafb] px-3.5 py-2.5 text-xs text-[#36212b] outline-none focus:border-[#be3568] input-fx"
                        />
                      </div>
                      <div>
                        <label className="block font-bold text-[#36212b] mb-1">
                          Phone / WhatsApp
                        </label>
                        <input
                          type="text"
                          value={editProfileForm.phone}
                          onChange={(e) =>
                            setEditProfileForm({
                              ...editProfileForm,
                              phone: e.target.value,
                            })
                          }
                          className="w-full rounded-xl border border-[#f4d7e1] bg-[#fffafb] px-3.5 py-2.5 text-xs text-[#36212b] outline-none focus:border-[#be3568] input-fx"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block font-bold text-[#36212b] mb-1">
                        Notes / Brief Biography
                      </label>
                      <textarea
                        rows={3}
                        value={editProfileForm.bio}
                        onChange={(e) =>
                          setEditProfileForm({
                            ...editProfileForm,
                            bio: e.target.value,
                          })
                        }
                        className="w-full rounded-xl border border-[#f4d7e1] bg-[#fffafb] p-3 text-xs text-[#36212b] outline-none focus:border-[#be3568] input-fx"
                      />
                    </div>

                    <div className="flex items-center justify-end gap-3 pt-3">
                      <button
                        type="button"
                        onClick={() => {
                          setEditProfileForm({ ...doctorProfile })
                          setProfilePhotoFile(null)
                        }}
                        className="rounded-xl border border-[#f4d7e1] bg-white px-4 py-2.5 font-bold text-[#825c6e] hover:bg-[#faedf2] transition cursor-pointer"
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        className="rounded-xl bg-[#be3568] px-5 py-2.5 font-bold text-white shadow-xs hover:bg-[#a62b58] transition cursor-pointer btn-primary"
                      >
                        Save Changes
                      </button>
                    </div>
                  </form>
                </div>
              </div>
            </section>
          )}
        </main>
      </div>

      {/* DETAIL PEMERIKSAAN MODAL */}
      {selectedHistoryItem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-[#2a1520]/50 p-2 backdrop-blur-sm modal-backdrop sm:p-4">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="history-detail-title"
            className="modal-panel flex max-h-[calc(100dvh-1rem)] w-full max-w-2xl flex-col overflow-hidden rounded-3xl bg-white shadow-2xl sm:max-h-[90dvh]"
          >
            <div className="flex shrink-0 items-start justify-between gap-4 border-b border-[#f4d7e1] bg-white px-4 py-4 sm:px-6">
              <div className="min-w-0">
                <span className="font-mono text-[10px] font-bold text-[#a67c8e]">
                  ID: {selectedHistoryItem.id} · {selectedHistoryItem.timestamp}
                </span>
                <h3
                  id="history-detail-title"
                  className="font-display text-lg font-bold leading-snug text-[#36212b] sm:text-xl"
                >
                  Examination Results: {selectedHistoryItem.patientName}
                </h3>
              </div>
              <button
                type="button"
                aria-label="Close examination details"
                onClick={() => setSelectedHistoryItem(null)}
                className="shrink-0 rounded-full p-2 text-[#a67c8e] hover:bg-[#faedf2] transition cursor-pointer"
              >
                <XIcon className="h-4 w-4" />
              </button>
            </div>

            <div className="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain px-4 py-4 sm:px-6">
              {selectedHistoryItem.imageUrl && (
                <div className="img-zoom pop-in flex max-h-48 items-center justify-center overflow-hidden rounded-2xl border border-[#f4d7e1] bg-black/5 sm:max-h-60">
                  <img
                    src={selectedHistoryItem.imageUrl}
                    alt={selectedHistoryItem.sampleName}
                    className="max-h-48 object-contain sm:max-h-60"
                  />
                </div>
              )}

              <div className="space-y-3 text-[13px] sm:text-sm">
                <div className="grid grid-cols-2 gap-2 bg-[#fffafb] p-3 rounded-2xl border border-[#f7e4eb]">
                  <div>
                    <span className="text-[#825c6e] block">
                      Medical Record Number:
                    </span>
                    <span className="font-bold text-[#36212b]">
                      {selectedHistoryItem.medicalRecordNo}
                    </span>
                  </div>
                  {selectedHistoryItem.magnification !==
                    "Not specified" && (
                    <div>
                      <span className="text-[#825c6e] block">Magnification:</span>
                      <span className="font-bold text-[#36212b]">
                        {selectedHistoryItem.magnification}
                      </span>
                    </div>
                  )}
                  <div>
                    <span className="text-[#825c6e] block">
                      Predicted Subtype:
                    </span>
                    <span className="font-bold text-[#be3568]">
                      {selectedHistoryItem.predictedSubtype}
                    </span>
                  </div>
                  <div>
                    <span className="text-[#825c6e] block">AI Confidence:</span>
                    <span className="font-bold text-[#36212b]">
                      {selectedHistoryItem.confidence}%
                    </span>
                  </div>
                </div>

                {selectedHistoryItem.geminiExplanation && (
                  <div className="rounded-2xl bg-[#fffafb] p-3.5 border border-[#f7e4eb] space-y-1">
                    <div className="flex items-center gap-1.5 font-bold text-[#be3568]">
                      <SparkleIcon className="h-3.5 w-3.5" />
                      <span>Gemini Prediction Summary:</span>
                    </div>
                    <p className="break-words leading-relaxed text-[#6d4e5d] [overflow-wrap:anywhere]">
                      {selectedHistoryItem.geminiExplanation}
                    </p>
                  </div>
                )}

                <div className="rounded-2xl bg-amber-50/70 p-3.5 border border-amber-200/60 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-[#7c5324] block">
                      Anatomic Pathologist Notes:
                    </span>
                    {!isEditingNotes && (
                      <button
                        type="button"
                        onClick={() => setIsEditingNotes(true)}
                        className="text-[10px] font-bold text-[#be3568] hover:underline cursor-pointer"
                      >
                        Edit Notes
                      </button>
                    )}
                  </div>
                  {isEditingNotes ? (
                    <>
                      <textarea
                        rows={4}
                        value={notesDraft}
                        onChange={(e) => setNotesDraft(e.target.value)}
                        placeholder="Enter microscopic evaluation, final diagnosis, or clinical instructions..."
                        className="w-full rounded-xl border border-[#f4d7e1] bg-white p-3 text-xs text-[#36212b] outline-none focus:border-[#be3568] input-fx"
                      />
                      <div className="flex justify-end gap-2">
                        <button
                          type="button"
                          disabled={isSavingNotes}
                          onClick={() => {
                            setNotesDraft(selectedHistoryItem.doctorNotes ?? "")
                            setIsEditingNotes(false)
                          }}
                          className="rounded-xl border border-[#f4d7e1] bg-white px-3.5 py-2 font-bold text-[#825c6e] hover:bg-[#faedf2] transition cursor-pointer disabled:opacity-50"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          disabled={isSavingNotes}
                          onClick={handleSaveHistoryNotes}
                          className="rounded-xl bg-[#be3568] px-4 py-2 font-bold text-white hover:bg-[#a62b58] transition cursor-pointer btn-primary disabled:opacity-50"
                        >
                          {isSavingNotes ? "Saving..." : "Save Notes"}
                        </button>
                      </div>
                    </>
                  ) : selectedHistoryItem.doctorNotes ? (
                    <p className="whitespace-pre-line break-words italic text-[#5c4021] [overflow-wrap:anywhere]">
                      "{selectedHistoryItem.doctorNotes}"
                    </p>
                  ) : (
                    <p className="text-[#a67c8e] italic">No notes yet.</p>
                  )}
                </div>
              </div>
            </div>

            <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-[#f4d7e1] bg-white/95 px-4 py-3 sm:px-6">
              <button
                onClick={() => window.print()}
                className="flex items-center gap-1.5 rounded-xl border border-[#f4d7e1] bg-white px-3.5 py-2 text-xs font-bold text-[#36212b] hover:bg-[#faedf2] transition cursor-pointer"
              >
                <DownloadIcon className="h-4 w-4" />
                <span>Print Examination Sheet</span>
              </button>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setIsChatbotOpen(true)
                  }}
                  className="flex items-center gap-1.5 rounded-xl bg-[#faedf2] border border-[#f4cddb] px-3.5 py-2 text-xs font-bold text-[#be3568] hover:bg-[#f6dbe6] transition cursor-pointer"
                >
                  <SparkleIcon className="h-4 w-4" />
                  <span>Ask the AI Assistant</span>
                </button>
                <button
                  onClick={() => setSelectedHistoryItem(null)}
                  className="rounded-xl bg-[#be3568] px-4 py-2 text-xs font-bold text-white hover:bg-[#a62b58] transition cursor-pointer btn-primary"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* CHATBOT GEMINI ASISTEN (Hanya dibuka melalui tombol hasil prediksi) */}
      <GeminiChatbot
        userId={userId}
        currentSample={activeChatSample}
        isOpen={isChatbotOpen}
        onClose={() => setIsChatbotOpen(false)}
        showToast={showToast}
      />
    </div>
  )
}
