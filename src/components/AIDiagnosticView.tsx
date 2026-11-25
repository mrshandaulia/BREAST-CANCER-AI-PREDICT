import React, { useRef, useState } from "react";
import {
  HistopathologySample,
  InferenceResult,
  HistoryRecord,
  ClassProbability,
  localizeTumorCategory,
} from "../types";
import { supabase } from "../lib/supabase";
import {
  SparkleIcon,
  HeartIcon,
  CheckCircleIcon,
  DownloadIcon,
  UploadIcon,
  AlertCircleIcon,
} from "./Icons";
import { AssistantResponse } from "./AssistantResponse";
import { apiUrl } from "../lib/api";
import { CountUp, ConfidenceRing } from "./Motion";
import { ImageLightbox, LightboxImage } from "./ImageLightbox";

const predictionLabels = {
  adenosis: { subtype: "Adenosis (A)", category: "Benign", code: "A" },
  ductal_carcinoma: { subtype: "Ductal Carcinoma (DC)", category: "Malignant", code: "DC" },
  fibroadenoma: { subtype: "Fibroadenoma (F)", category: "Benign", code: "F" },
  lobular_carcinoma: { subtype: "Lobular Carcinoma (LC)", category: "Malignant", code: "LC" },
  mucinous_carcinoma: { subtype: "Mucinous Carcinoma (MC)", category: "Malignant", code: "MC" },
  papillary_carcinoma: { subtype: "Papillary Carcinoma (PC)", category: "Malignant", code: "PC" },
  phyllodes_tumor: { subtype: "Phyllodes Tumor (PT)", category: "Benign", code: "PT" },
  tubular_adenoma: { subtype: "Tubular Adenoma (TA)", category: "Benign", code: "TA" },
} as const;

type PredictionClass = keyof typeof predictionLabels;

interface PredictionResponse {
  predicted_class?: string;
  confidence?: number;
  model?: string;
  gradcam_image?: string;
  overlay_image?: string;
  probabilities?: ClassProbability[];
  error?: string;
  code?: string;
}

interface GeminiResponse {
  text?: string;
  error?: string;
}

interface AIDiagnosticViewProps {
  userId: string;
  showToast: (title: string, message: string, type: "success" | "info" | "warning") => void;
  onOpenChatbot: (sample: HistopathologySample | null) => void;
  onSaveToHistory?: (record: HistoryRecord) => void;
}

export function AIDiagnosticView({
  userId,
  showToast,
  onOpenChatbot,
  onSaveToHistory,
}: AIDiagnosticViewProps) {
  // Manual Patient & Examination Inputs (Doctor enters manually)
  const [patientName, setPatientName] = useState("");
  const [medicalRecordNo, setMedicalRecordNo] = useState("");

  // Uploaded Image State (Starts empty)
  const [uploadedImage, setUploadedImage] = useState<string | null>(null);
  const [uploadedFileName, setUploadedFileName] = useState<string>("");
  const [uploadedFile, setUploadedFile] = useState<File | null>(null);
  const [isDraggingImage, setIsDraggingImage] = useState(false);
  // Pemeriksaan jenis citra langsung setelah diunggah (sebelum prediksi).
  const [imageCheck, setImageCheck] = useState<"idle" | "checking" | "valid" | "invalid" | "unknown">("idle");
  const imageCheckToken = useRef(0);

  // Analysis State
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [analysisStep, setAnalysisStep] = useState("");
  const [result, setResult] = useState<InferenceResult | null>(null);
  const [summaryScanId, setSummaryScanId] = useState<string | null>(null);
  const isSummarizing = result !== null && summaryScanId === result.scanId;
  const [analysisError, setAnalysisError] = useState<{ title: string; message: string } | null>(null);

  // Doctor's Manual Clinical Notes
  const [doctorNotes, setDoctorNotes] = useState("");
  const [isSaved, setIsSaved] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [previewIndex, setPreviewIndex] = useState<number | null>(null);

  const handleImageFile = (file: File, input?: HTMLInputElement) => {
    if (file.type !== "image/png" && file.type !== "image/jpeg") {
      showToast("Unsupported Format", "The model backend accepts PNG or JPEG images only.", "warning");
      if (input) input.value = "";
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      showToast("Image Too Large", "The maximum image size is 10 MB.", "warning");
      if (input) input.value = "";
      return;
    }
    const url = URL.createObjectURL(file);
    if (uploadedImage?.startsWith("blob:")) URL.revokeObjectURL(uploadedImage);
    setUploadedImage(url);
    setUploadedFileName(file.name);
    setUploadedFile(file);
    setResult(null);
    setAnalysisError(null);
    setIsSaved(false);
    void checkImageType(file);
  };

  const checkImageType = async (file: File) => {
    const token = ++imageCheckToken.current;
    setImageCheck("checking");
    try {
      const formData = new FormData();
      formData.append("image", file);
      const response = await fetch(apiUrl("/api/validate-image"), { method: "POST", body: formData });
      const data = await response.json().catch((): { error?: string; code?: string } => ({}));
      if (token !== imageCheckToken.current) return;
      if (data.code === "not_histopathology") {
        setImageCheck("invalid");
        setAnalysisError({
          title: "Not a Histopathology Image",
          message: data.error || "The uploaded image was not detected as a breast histopathology image.",
        });
        showToast("Not a Histopathology Image", "Upload a breast tissue microscopy image stained with H&E.", "warning");
        return;
      }
      if (!response.ok) {
        setImageCheck("invalid");
        setAnalysisError({ title: "Image Could Not Be Processed", message: data.error || "The backend rejected this image." });
        showToast("Image Could Not Be Processed", data.error || "The backend rejected this image.", "warning");
        return;
      }
      setImageCheck("valid");
      showToast("Image Verified", `File "${file.name}" was detected as a histopathology image and is ready for analysis.`, "success");
    } catch {
      // Backend tidak terjangkau: jangan blokir; pemeriksaan diulang saat prediksi.
      if (token !== imageCheckToken.current) return;
      setImageCheck("unknown");
      showToast("Image Selected", `File "${file.name}" is ready for analysis.`, "info");
    }
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const input = e.currentTarget;
    const file = input.files?.[0];
    if (file) handleImageFile(file, input);
  };

  const handleImageDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDraggingImage(false);
    if (isAnalyzing) return;
    const file = e.dataTransfer.files[0];
    if (file) handleImageFile(file);
  };

  const handleImagePaste = (e: React.ClipboardEvent<HTMLDivElement>) => {
    if (isAnalyzing) return;
    const image = Array.from(e.clipboardData.items)
      .find((item) => item.type.startsWith("image/"))
      ?.getAsFile();
    if (!image) return;
    e.preventDefault();
    handleImageFile(image);
  };

  const loadGeminiSummary = async (
    scanId: string,
    predictedClass: string,
    confidence: number,
    probabilities: ClassProbability[],
  ) => {
    setSummaryScanId(scanId);
    let geminiInterpretation: string;
    try {
      const explanationResponse = await fetch(apiUrl("/api/gemini/explain"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ predicted_class: predictedClass, confidence, probabilities }),
      });
      const explanationData = await explanationResponse.json().catch((): GeminiResponse => ({
        error: "The backend did not return a valid summary.",
      })) as GeminiResponse;
      if (!explanationResponse.ok || !explanationData.text) {
        throw new Error(explanationData.error || "Gemini could not create a summary.");
      }
      geminiInterpretation = explanationData.text;
    } catch (error) {
      geminiInterpretation = error instanceof Error
        ? `A result summary is unavailable: ${error.message}`
        : "A result summary is unavailable. Check the backend.";
      showToast("Gemini Summary Unavailable", geminiInterpretation, "warning");
    }
    // Abaikan ringkasan bila pengguna sudah menganalisis citra lain.
    setResult((current) =>
      current?.scanId === scanId ? { ...current, geminiInterpretation } : current
    );
    setSummaryScanId((current) => (current === scanId ? null : current));
  };

  const handleStartAnalysis = async () => {
    if (!uploadedFile || !uploadedImage) {
      showToast("No Image Selected", "Please upload a microscopy image first.", "warning");
      return;
    }

    setIsAnalyzing(true);
    setAnalysisError(null);
    setAnalysisStep("Verifying the histopathology image and sending it to the classifier...");

    try {
      const formData = new FormData();
      formData.append("image", uploadedFile);
      const response = await fetch(apiUrl("/api/predict"), { method: "POST", body: formData });
      const data = await response.json().catch((): PredictionResponse => ({
        error: "The backend response is invalid. Make sure the Flask backend is running at localhost:5000.",
      })) as PredictionResponse;

      if (data.code === "not_histopathology") {
        setResult(null);
        setAnalysisError({
          title: "Not a Histopathology Image",
          message: data.error || "The uploaded image was not detected as a breast histopathology image.",
        });
        showToast("Not a Histopathology Image", "Prediction was not run for this image.", "warning");
        return;
      }
      if (!response.ok) {
        throw new Error(data.error || "The backend failed to process the image.");
      }
      if (
        typeof data.predicted_class !== "string" ||
        !Object.prototype.hasOwnProperty.call(predictionLabels, data.predicted_class)
      ) {
        throw new Error("The backend returned an unknown prediction class.");
      }
      if (typeof data.confidence !== "number" || !Number.isFinite(data.confidence) || data.confidence < 0 || data.confidence > 100) {
        throw new Error("The backend did not return a valid prediction score.");
      }
      const confidence = data.confidence;
      if (!data.gradcam_image?.startsWith("data:image/png;base64,") || !data.overlay_image?.startsWith("data:image/png;base64,")) {
        throw new Error("The backend did not return Grad-CAM and overlay visualizations.");
      }
      if (
        !Array.isArray(data.probabilities) ||
        data.probabilities.length !== Object.keys(predictionLabels).length ||
        data.probabilities.some((item) =>
          !item ||
          typeof item.class_name !== "string" ||
          !Object.prototype.hasOwnProperty.call(predictionLabels, item.class_name) ||
          typeof item.percent !== "number" ||
          !Number.isFinite(item.percent) ||
          item.percent < 0 ||
          item.percent > 100
        )
      ) {
        throw new Error("The backend did not return a valid class-score distribution.");
      }
      const predictedScore = data.probabilities.find(
        (item) => item.class_name === data.predicted_class
      )?.percent;
      if (
        predictedScore !== data.confidence ||
        data.probabilities.some((item) => item.percent > confidence)
      ) {
        throw new Error("The predicted class does not match the highest score.");
      }

      const prediction = predictionLabels[data.predicted_class as PredictionClass];
      const predictedSubtype = prediction.subtype;
      const predictedCategory = prediction.category;
      const classProbabilities = data.probabilities;
      const scanTimestamp = Date.now();
      const scanNonce = crypto.randomUUID().slice(0, 8);

      const currentSample: HistopathologySample = {
        id: `DIAG-${scanTimestamp}-${scanNonce}`,
        patientCode: medicalRecordNo || "RM-PASIEN",
        sampleCode: uploadedFileName,
        category: predictedCategory,
        subtype: predictedSubtype,
        subtypeCode: prediction.code,
        magnification: "Not specified",
        stainMethod: "Hematoxylin & Eosin (H&E)",
        originalImageUrl: uploadedImage,
        gradCamHeatmapUrl: data.gradcam_image,
        overlayImageUrl: data.overlay_image,
        description: `The model classified the image as ${data.predicted_class}.`,
        clinicalSignificance: "The model softmax score is not a calibrated clinical probability or diagnosis. Results must be verified by an anatomical pathologist.",
        modelConfidence: confidence,
        classProbabilities,
      };

      const analysisResult: InferenceResult = {
        scanId: `CAD-${scanTimestamp}-${scanNonce}`,
        sample: currentSample,
        predictedSubtype,
        predictedCategory,
        confidenceScore: confidence,
        modelUsed: data.model || "EfficientNet-B0 + Hybrid QNN",
        geminiInterpretation: "",
        timestamp: new Date().toLocaleString("en-US"),
      };

      // Tampilkan hasil model segera; ringkasan Gemini menyusul tanpa menahan hasil.
      setResult(analysisResult);
      showToast("Model Prediction Complete", `${predictedSubtype} · model score ${confidence}%`, "success");
      void loadGeminiSummary(analysisResult.scanId, data.predicted_class, confidence, classProbabilities);
    } catch (error) {
      const message = error instanceof TypeError
        ? "Could not connect to the backend. Run the Flask backend at localhost:5000."
        : error instanceof Error
          ? error.message
          : "Prediction failed. Make sure the Flask backend is running at localhost:5000.";
      setAnalysisError({ title: "Prediction Failed", message });
      showToast("Prediction Failed", message, "warning");
    } finally {
      setIsAnalyzing(false);
    }
  };

  const handleSaveNotes = async () => {
    if (isSummarizing) return;
    if (!result || !uploadedFile || isSaving) {
      showToast("Incomplete Data", "Upload and analyze an image before saving it to history.", "warning");
      return;
    }

    setIsSaving(true);
    let imagePath: string | undefined;
    try {
      const safeFileName = uploadedFile.name.replace(/[^a-zA-Z0-9._-]/g, "_");
      imagePath = `${userId}/${result.scanId}-${crypto.randomUUID()}-${safeFileName}`;
      const { data: previousRecord, error: previousError } = await supabase
        .from("exam_records")
        .select("image_path")
        .eq("scan_id", result.scanId)
        .eq("user_id", userId)
        .maybeSingle();
      if (previousError) throw previousError;

      const { error: uploadError } = await supabase.storage
        .from("clinical-images")
        .upload(imagePath, uploadedFile, { contentType: uploadedFile.type, upsert: false });
      if (uploadError) throw uploadError;

      const savedResult: InferenceResult = {
        ...result,
        sample: { ...result.sample, originalImageUrl: imagePath },
      };
      const { error: recordError } = await supabase.from("exam_records").upsert({
        scan_id: result.scanId,
        user_id: userId,
        patient_name: patientName.trim() || "Independent Patient",
        medical_record_no: medicalRecordNo.trim() || result.sample.patientCode,
        sample_name: uploadedFileName || "Histopathology Image",
        image_path: imagePath,
        predicted_subtype: result.predictedSubtype,
        predicted_category: result.predictedCategory,
        confidence: result.confidenceScore,
        magnification: "Not specified",
        model_used: result.modelUsed,
        gemini_explanation: result.geminiInterpretation,
        doctor_notes: doctorNotes.trim() || "Awaiting verification by an anatomical pathologist.",
        status: "Awaiting Evaluation",
        prediction_data: savedResult,
      }, { onConflict: "scan_id" });
      if (recordError) throw recordError;

      if (previousRecord?.image_path) {
        await supabase.storage.from("clinical-images").remove([previousRecord.image_path]);
      }
      const { data: signedImage } = await supabase.storage
        .from("clinical-images")
        .createSignedUrl(imagePath, 3600);
      setIsSaved(true);
      onSaveToHistory?.({
        id: result.scanId,
        patientName: patientName.trim() || "Independent Patient",
        medicalRecordNo: medicalRecordNo.trim() || result.sample.patientCode,
        sampleName: uploadedFileName || "Histopathology Image",
        timestamp: result.timestamp,
        predictedSubtype: result.predictedSubtype,
        predictedCategory: result.predictedCategory,
        confidence: result.confidenceScore,
        magnification: "Not specified",
        modelUsed: result.modelUsed,
        imageUrl: signedImage?.signedUrl,
        geminiExplanation: result.geminiInterpretation,
        doctorNotes: doctorNotes.trim() || "Awaiting verification by an anatomical pathologist.",
        isRead: false,
        status: "Awaiting Evaluation",
      });
      showToast("Saved to History", "The image, prediction result, and notes were saved to Supabase.", "success");
    } catch (error) {
      if (imagePath) await supabase.storage.from("clinical-images").remove([imagePath]);
      const errorDetails = error && typeof error === "object"
        ? error as { message?: unknown; details?: unknown; hint?: unknown; code?: unknown }
        : undefined;
      const message = [errorDetails?.message, errorDetails?.details, errorDetails?.hint]
        .filter((detail): detail is string => typeof detail === "string" && detail.length > 0)
        .join(" ") || (error instanceof Error ? error.message : "An error occurred while saving the history record.");
      const code = typeof errorDetails?.code === "string" ? ` (${errorDetails.code})` : "";
      showToast("History Save Failed", `${message}${code}`, "warning");
    } finally {
      setIsSaving(false);
    }
  };

  const handleReset = () => {
    if (uploadedImage?.startsWith("blob:")) URL.revokeObjectURL(uploadedImage);
    setUploadedImage(null);
    setUploadedFileName("");
    setUploadedFile(null);
    imageCheckToken.current += 1;
    setImageCheck("idle");
    setResult(null);
    setAnalysisError(null);
    setDoctorNotes("");
    setIsSaved(false);
  };

  const analysisSteps = [
    {
      title: "Upload & verify image",
      detail: !uploadedImage
        ? "Choose an H&E image to analyze"
        : imageCheck === "checking"
          ? "Checking image type..."
          : imageCheck === "invalid"
            ? "Not a histopathology image"
            : uploadedFileName,
      state: !uploadedImage || imageCheck === "checking" ? "active" : imageCheck === "invalid" ? "error" : "done",
    },
    {
      title: "Model prediction",
      detail: isAnalyzing ? "The model is processing the image..." : result ? `${result.predictedSubtype} · ${result.confidenceScore}%` : "8-subtype classification + Grad-CAM",
      state: result ? "done" : isAnalyzing ? "active" : uploadedImage && (imageCheck === "valid" || imageCheck === "unknown") ? "ready" : "idle",
    },
    {
      title: "Gemini summary",
      detail: isSummarizing ? "Creating result summary..." : result ? "Summary available" : "Automatic model-result interpretation",
      state: isSummarizing ? "active" : result ? "done" : "idle",
    },
    {
      title: "Save to history",
      detail: isSaved ? "Saved to Supabase" : isSaving ? "Saving..." : "Doctor verification note",
      state: isSaved ? "done" : isSaving ? "active" : result && !isSummarizing ? "ready" : "idle",
    },
  ] as const;

  const imageRequirements = [
    "Hematoxylin & Eosin (H&E) staining",
    "PNG/JPEG format, maximum 10 MB",
    "Sharp focus with minimal artifacts",
    "Microscope magnification 40×–400×",
  ];

  const visualizationImages: LightboxImage[] = result
    ? [
        { title: "Original Image", src: result.sample.originalImageUrl },
        { title: "Grad-CAM", src: result.sample.gradCamHeatmapUrl },
        { title: "Overlay", src: result.sample.overlayImageUrl },
      ].filter((image): image is LightboxImage => Boolean(image.src))
    : [];

  return (
    <div className="space-y-4 page-enter">
      {/* Clinician Welcome & Instructions */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 border-b border-[#f4d7e1] pb-3">
        <div>
          <h2 className="font-display text-2xl font-bold text-gradient">
            Upload Image & Run CAD Analysis
          </h2>
          <p className="mt-0.5 text-xs text-[#825c6e]">
            Upload an H&amp;E slide, run an eight-subtype prediction, then verify and save the result.
          </p>
        </div>

        {result && (
          <button
            onClick={handleReset}
            className="pop-in rounded-xl border border-[#f4d7e1] bg-white px-3.5 py-2 text-xs font-bold text-[#825c6e] hover:bg-[#faedf2] hover:-translate-y-0.5 transition cursor-pointer"
          >
            New Examination
          </button>
        )}
      </div>

      {/* SECTION 1: UPLOAD & EXAMINATION SETTINGS */}
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1.65fr)_minmax(0,1fr)] stagger">
        {/* Kolom kiri: zona unggah */}
        <div className="flex flex-col rounded-3xl border border-[#f4d7e1] bg-white p-4 sm:p-5 shadow-2xs spot card-glow">
          <div className="mb-3 flex items-center justify-between gap-3">
            <div>
              <h3 className="font-display text-base font-bold text-[#36212b]">Upload Slide</h3>
              <p className="text-[11px] text-[#9f7587]">Microscopy Image File (H&amp;E)</p>
            </div>
            <span className="rounded-full border border-[#f4cddb] bg-[#faedf2] px-2.5 py-1 text-[10px] font-bold text-[#be3568]">
              Ctrl+V to paste
            </span>
          </div>

          <div
            tabIndex={0}
            onDragEnter={(e) => {
              e.preventDefault();
              if (!isAnalyzing) setIsDraggingImage(true);
            }}
            onDragOver={(e) => e.preventDefault()}
            onDragLeave={(e) => {
              if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                setIsDraggingImage(false);
              }
            }}
            onDrop={handleImageDrop}
            onPaste={handleImagePaste}
            className={`upload-zone dot-grid relative flex min-h-[17rem] flex-1 flex-col items-center justify-center overflow-hidden rounded-2xl border-2 border-dashed p-4 sm:p-5 text-center transition cursor-pointer focus:outline-none focus:ring-2 focus:ring-[#be3568] ${
              isDraggingImage
                ? "border-[#be3568] bg-[#faedf2] is-dragging"
                : "border-[#f4d7e1] bg-[#fffafb] hover:border-[#be3568]"
            }`}
          >
            <input
              type="file"
              accept="image/png,image/jpeg"
              disabled={isAnalyzing}
              onChange={handleFileUpload}
              className="absolute inset-0 z-[1] opacity-0 cursor-pointer w-full h-full"
            />
            {/* Bingkai jendela bidik mikroskop (dekoratif) */}
            <span className="pointer-events-none absolute left-3 top-3 h-5 w-5 rounded-tl-lg border-l-2 border-t-2 border-[#e9a8c0]" />
            <span className="pointer-events-none absolute right-3 top-3 h-5 w-5 rounded-tr-lg border-r-2 border-t-2 border-[#e9a8c0]" />
            <span className="pointer-events-none absolute bottom-3 left-3 h-5 w-5 rounded-bl-lg border-b-2 border-l-2 border-[#e9a8c0]" />
            <span className="pointer-events-none absolute bottom-3 right-3 h-5 w-5 rounded-br-lg border-b-2 border-r-2 border-[#e9a8c0]" />

            {uploadedImage ? (
              <div key={uploadedImage} className="pop-in flex w-full flex-col items-center gap-3">
                <div className={`img-zoom relative rounded-xl border bg-white p-1.5 shadow-lg ${imageCheck === "invalid" ? "border-red-300 shadow-red-500/20 ring-2 ring-red-400" : "border-[#f4d7e1] shadow-[#be3568]/15"}`}>
                  <img
                    src={uploadedImage}
                    alt="Preview of uploaded image"
                    className="mx-auto max-h-64 rounded-lg object-contain"
                  />
                </div>
                <div className="flex max-w-full flex-wrap items-center justify-center gap-2 text-[10px]">
                  <span className="max-w-[16rem] truncate rounded-full bg-white px-2.5 py-1 font-bold text-[#be3568] ring-1 ring-[#f4d7e1]">
                    {uploadedFileName}
                  </span>
                  {uploadedFile && (
                    <span className="rounded-full bg-white px-2.5 py-1 font-semibold text-[#825c6e] ring-1 ring-[#f4d7e1]">
                      {uploadedFile.type === "image/png" ? "PNG" : "JPEG"} · {(uploadedFile.size / 1024 / 1024).toFixed(2)} MB
                    </span>
                  )}
                  {imageCheck === "checking" && (
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-white px-2.5 py-1 font-semibold text-[#be3568] ring-1 ring-[#f4cddb]">
                      <span className="orbit h-3 w-3 rounded-full border-2 border-[#f4cddb] border-t-[#be3568]" />
                      Checking image type...
                    </span>
                  )}
                  {imageCheck === "valid" && (
                    <span className="pop-in inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 font-bold text-emerald-700 ring-1 ring-emerald-200">
                      <CheckCircleIcon className="h-3 w-3" />
                      Histopathology image
                    </span>
                  )}
                  {imageCheck === "invalid" && (
                    <span className="pop-in inline-flex items-center gap-1 rounded-full bg-red-50 px-2.5 py-1 font-bold text-red-700 ring-1 ring-red-200">
                      <AlertCircleIcon className="h-3 w-3" />
                      Not a histopathology image
                    </span>
                  )}
                  <span className="text-[#825c6e]">Click to replace the image file</span>
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                <div className="upload-icon mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-gradient-to-br from-[#faedf2] to-[#f6cfdd] text-[#be3568] shadow-md shadow-[#be3568]/15">
                  <UploadIcon className="h-7 w-7" />
                </div>
                <div>
                  <p className="text-sm font-bold text-[#36212b]">
                    Choose, drag, or paste a histopathology image here
                  </p>
                  <p className="mt-1 text-[11px] text-[#a67c8e]">
                    PNG or JPEG · Maximum 10 MB · Paste with Ctrl+V
                  </p>
                </div>
                <span className="inline-flex rounded-xl border border-[#f4cddb] bg-white px-3.5 py-1.5 text-[11px] font-bold text-[#be3568] shadow-xs">
                  Browse Files
                </span>
              </div>
            )}
            {isAnalyzing && (
              <div
                role="status"
                aria-live="polite"
                className="fade-in absolute inset-0 z-10 flex flex-col items-center justify-center gap-3 rounded-2xl bg-white/85 px-4 text-center backdrop-blur-[3px]"
              >
                <div className="scan-grid" />
                <div className="scan-line" />
                <div className="relative flex h-16 w-16 items-center justify-center rounded-full bg-[#faedf2] text-[#be3568] shadow-sm">
                  <span className="orbit absolute -inset-1.5 rounded-full border-2 border-transparent border-t-[#d84679] border-r-[#f9a8d4]" />
                  <HeartIcon className="h-7 w-7 heartbeat" />
                </div>
                <div className="space-y-1">
                  <p className="text-sm font-bold text-[#36212b]">Analyzing image...</p>
                  <p className="text-xs text-[#825c6e]">{analysisStep} Please wait.</p>
                </div>
              </div>
            )}
          </div>

          {analysisError && (
            <div
              role="alert"
              className="pop-in mt-3 flex items-start gap-3 rounded-2xl border border-red-200 bg-red-50 p-4 text-left"
            >
              <AlertCircleIcon className="h-5 w-5 shrink-0 text-red-600 mt-0.5" />
              <div className="space-y-1">
                <p className="text-sm font-bold text-red-700">{analysisError.title}</p>
                <p className="text-xs text-red-700/90">{analysisError.message}</p>
              </div>
            </div>
          )}

          {/* Prediction Trigger */}
          <div className="mt-4 flex flex-col-reverse items-stretch justify-between gap-3 sm:flex-row sm:items-center">
            <p className="text-[11px] leading-relaxed text-[#9f7587]">
              Model output is supportive and must be verified by an anatomical pathologist.
            </p>
            <button
              type="button"
              onClick={handleStartAnalysis}
              disabled={isAnalyzing || !uploadedImage || imageCheck === "checking" || imageCheck === "invalid"}
              className="w-full sm:w-auto min-w-56 shrink-0 flex items-center justify-center gap-2 rounded-xl bg-[#be3568] px-6 py-3 text-xs font-bold text-white shadow-sm hover:bg-[#a62b58] transition disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer btn-primary"
            >
              {isAnalyzing ? (
                <>
                  <span className="orbit h-4 w-4 rounded-full border-2 border-white/40 border-t-white" />
                  <span>Processing Analysis...</span>
                </>
              ) : imageCheck === "checking" ? (
                <>
                  <span className="orbit h-4 w-4 rounded-full border-2 border-white/40 border-t-white" />
                  <span>Checking Image...</span>
                </>
              ) : (
                <>
                  <SparkleIcon className="h-4 w-4 text-[#fed7e2]" />
                  <span>Start Image Prediction</span>
                </>
              )}
            </button>
          </div>
        </div>

        {/* Kolom kanan: data pasien, status, syarat citra */}
        <div className="flex flex-col gap-4">
          <div className="rounded-3xl border border-[#f4d7e1] bg-white p-4 sm:p-5 shadow-2xs spot card-glow">
            <h3 className="font-display text-base font-bold text-[#36212b]">Examination Data</h3>
            <div className="mt-2.5 space-y-2.5">
              <div>
                <label className="block text-xs font-bold text-[#36212b] mb-1">
                  Patient Name (Optional):
                </label>
                <input
                  type="text"
                  value={patientName}
                  onChange={(e) => setPatientName(e.target.value)}
                  placeholder="Enter patient name..."
                  className="w-full rounded-xl border border-[#f4d7e1] bg-[#fdf6f8] px-3.5 py-2.5 text-xs text-[#36212b] outline-none focus:border-[#be3568] input-fx focus:bg-white"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-[#36212b] mb-1">
                  Medical Record / Biopsy Number (Optional):
                </label>
                <input
                  type="text"
                  value={medicalRecordNo}
                  onChange={(e) => setMedicalRecordNo(e.target.value)}
                  placeholder="Example: RM-2026-0918"
                  className="w-full rounded-xl border border-[#f4d7e1] bg-[#fdf6f8] px-3.5 py-2.5 text-xs font-mono text-[#36212b] outline-none focus:border-[#be3568] input-fx focus:bg-white"
                />
              </div>
            </div>
          </div>

          <div className="rounded-3xl border border-[#f4d7e1] bg-white p-4 sm:p-5 shadow-2xs spot card-glow">
            <h3 className="font-display text-base font-bold text-[#36212b]">Analysis Status</h3>
            <ol className="mt-2.5">
              {analysisSteps.map((step, index) => (
                <li key={step.title} className="relative flex gap-3 pb-2.5 last:pb-0">
                  {index < analysisSteps.length - 1 && (
                    <span
                      className={`absolute left-[13px] top-7 bottom-0 w-0.5 rounded-full transition-colors duration-500 ${
                        step.state === "done" ? "bg-[#be3568]" : "bg-[#f4d7e1]"
                      }`}
                    />
                  )}
                  <span
                    className={`relative flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[11px] font-bold transition-all duration-500 ${
                      step.state === "done"
                        ? "bg-[#be3568] text-white shadow-md shadow-[#be3568]/30"
                        : step.state === "error"
                          ? "bg-red-500 text-white shadow-md shadow-red-500/30"
                          : step.state === "active"
                          ? "border-2 border-[#be3568] bg-white text-[#be3568] pulse-dot"
                          : step.state === "ready"
                            ? "bg-[#faedf2] text-[#be3568] ring-1 ring-[#f4cddb]"
                            : "bg-[#fdf6f8] text-[#c4a3b1] ring-1 ring-[#f4d7e1]"
                    }`}
                  >
                    {step.state === "done" ? <CheckCircleIcon className="h-4 w-4" /> : step.state === "error" ? <AlertCircleIcon className="h-4 w-4" /> : index + 1}
                  </span>
                  <div className="min-w-0 pt-0.5">
                    <p className={`text-xs font-bold ${step.state === "idle" ? "text-[#a68a97]" : "text-[#36212b]"}`}>{step.title}</p>
                    <p className={`truncate text-[11px] ${step.state === "error" ? "font-semibold text-red-600" : "text-[#9f7587]"}`}>{step.detail}</p>
                  </div>
                </li>
              ))}
            </ol>
          </div>

          <div className="flex-1 rounded-3xl border border-[#f4cddb] bg-gradient-to-br from-[#fffafb] to-[#fbe8f0] p-4 sm:px-5 shadow-2xs">
            <h3 className="font-display text-base font-bold text-[#36212b]">Image Requirements</h3>
            <ul className="mt-2.5 grid gap-1.5">
              {imageRequirements.map((requirement) => (
                <li key={requirement} className="flex items-start gap-2 text-[11px] text-[#6d4e5d]">
                  <CheckCircleIcon className="mt-px h-3.5 w-3.5 shrink-0 text-[#be3568]" />
                  <span>{requirement}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>

      {/* SECTION 2: CLINICAL RESULTS (Only visible after prediction!) */}
      {result && (
        <div key={result.scanId} className="rounded-3xl border border-[#f4d7e1] bg-white p-6 shadow-2xs spot card-glow space-y-6 page-enter">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-[#f7e4eb]">
            <h3 className="font-display text-base font-bold text-[#36212b] flex items-center gap-2">
              <span>Model Prediction Results</span>
            </h3>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => window.print()}
                className="flex items-center gap-1.5 rounded-xl border border-[#f4d7e1] bg-white px-3 py-1.5 text-xs font-bold text-[#36212b] hover:bg-[#faedf2] transition cursor-pointer"
              >
                <DownloadIcon className="h-3.5 w-3.5" />
                <span>Print Report</span>
              </button>
            </div>
          </div>

          {/* Top Result Banner */}
          <div
            className={`pop-in rounded-2xl p-4 border flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${
              result.predictedCategory.includes("Malignant")
                ? "bg-red-50/80 border-red-200 text-red-900"
                : "bg-emerald-50/80 border-emerald-200 text-emerald-900"
            }`}
          >
            <div>
              <span className="text-[10px] uppercase font-bold tracking-wider block opacity-75">
                Selected Predicted Class:
              </span>
              <h4 className="font-display text-xl font-bold mt-0.5">
                {result.predictedSubtype}
              </h4>
              <p className="text-xs opacity-85 mt-0.5">
                Category: <strong>{localizeTumorCategory(result.predictedCategory)}</strong>
              </p>
            </div>

            <div className="flex items-center justify-end gap-4 sm:border-l sm:border-current/20 sm:pl-6">
              <div className="text-right">
                <span className="text-[10px] uppercase font-bold tracking-wider block opacity-75">
                  Model Score (softmax):
                </span>
                <p className="font-display text-3xl font-bold">
                  <CountUp value={result.confidenceScore} />%
                </p>
              </div>
              <ConfidenceRing value={result.confidenceScore} size={64}>
                <SparkleIcon className="h-5 w-5" />
              </ConfidenceRing>
            </div>
          </div>
          <div className="rounded-2xl border border-[#f4cddb] bg-gradient-to-br from-[#fffafb] to-[#fdf0f5] p-4 space-y-3 page-enter delay-1">
            <div className="flex items-center gap-1.5 font-bold text-xs text-[#be3568]">
              <SparkleIcon className="h-4 w-4" />
              <span>Result Summary</span>
            </div>
            <div className="text-[13px] leading-6 text-[#704859]">
              {isSummarizing ? (
                <p className="flex items-center gap-2 text-xs text-[#825c6e]">
                  <span className="flex gap-1">
                    <span className="typing-dot h-1.5 w-1.5 rounded-full bg-[#be3568]" />
                    <span className="typing-dot h-1.5 w-1.5 rounded-full bg-[#be3568]" />
                    <span className="typing-dot h-1.5 w-1.5 rounded-full bg-[#be3568]" />
                  </span>
                  Creating a Gemini summary... The prediction results below are ready to review.
                </p>
              ) : (
                <AssistantResponse text={result.geminiInterpretation} />
              )}
            </div>
          </div>
          {/* Source image, Grad-CAM, overlay, and model prediction details */}
          <div className="space-y-5">
            <div>
              <h4 className="mb-3 text-xs font-bold text-[#36212b]">Model Result Visualizations</h4>
              <div className="grid gap-3 sm:grid-cols-3 stagger">
                {visualizationImages.map((image, index) => (
                  <figure key={image.title} className="min-w-0 space-y-2">
                    <figcaption className="text-[11px] font-bold text-[#6d4e5d]">{image.title}</figcaption>
                    <button
                      type="button"
                      onClick={() => setPreviewIndex(index)}
                      className="img-zoom group relative block w-full overflow-hidden rounded-xl border border-[#f4d7e1] bg-white transition hover:shadow-lg hover:shadow-[#be3568]/15 cursor-zoom-in"
                      title={`Enlarge ${image.title}`}
                    >
                      <img
                        src={image.src}
                        alt={`${image.title} histopathology image`}
                        className="block h-auto w-full"
                      />
                      <span className="pointer-events-none absolute bottom-2 right-2 rounded-full bg-black/55 px-2.5 py-1 text-[10px] font-bold text-white opacity-0 transition group-hover:opacity-100">
                        Click to enlarge
                      </span>
                    </button>
                  </figure>
                ))}
              </div>
              <ImageLightbox images={visualizationImages} index={previewIndex} onIndexChange={setPreviewIndex} />
            </div>

            <div className="grid gap-4 lg:grid-cols-2 stagger">
              {/* AI ASSISTANT FEATURE (APPEARS ONLY AFTER PREDICTION IS READY!) */}
              <div className="spot rounded-2xl bg-gradient-to-br from-[#faedf2] via-[#fbe3ec] to-[#f8d6e3] p-4 border border-[#f4cddb] flex flex-col items-start justify-between gap-4 shadow-2xs lift">
                <div>
                  <div className="flex items-center gap-1.5 font-bold text-xs text-[#be3568]">
                    <SparkleIcon className="h-4 w-4" />
                    <span>Clinical AI Assistant (Gemini)</span>
                  </div>
                  <p className="text-xs text-[#704859] mt-1">
                    Consult on the <strong>{result.predictedSubtype}</strong> microscopy finding or ask a question specific to this sample.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onOpenChatbot(result.sample)}
                  className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#be3568] px-4 py-2.5 text-xs font-bold text-white shadow-xs hover:bg-[#a62b58] transition shrink-0 cursor-pointer btn-primary"
                >
                  <SparkleIcon className="h-4 w-4" />
                  <span>Ask the AI Assistant</span>
                </button>
              </div>

              {/* Doctor's Manual Notes Form */}
              <div className="space-y-2 pt-1">
                <label className="block text-xs font-bold text-[#36212b]">
                  Anatomic Pathologist Verification Notes:
                </label>
                <textarea
                  rows={2}
                  value={doctorNotes}
                  onChange={(e) => {
                    setDoctorNotes(e.target.value);
                    setIsSaved(false);
                  }}
                  placeholder="Enter microscopic evaluation, final diagnosis, or clinical instructions..."
                  className="w-full rounded-xl border border-[#f4d7e1] bg-white p-3 text-xs text-[#36212b] outline-none focus:border-[#be3568] input-fx"
                />
                <button
                  type="button"
                  onClick={handleSaveNotes}
                  disabled={isSaving || isSaved || isSummarizing}
                  className="w-full flex items-center justify-center gap-1.5 rounded-xl bg-[#be3568] py-2.5 text-xs font-bold text-white hover:bg-[#a62b58] transition shadow-xs cursor-pointer btn-primary"
                >
                  <CheckCircleIcon className="h-4 w-4" />
                  <span>{isSummarizing ? "Waiting for Gemini summary..." : isSaving ? "Saving to Supabase..." : isSaved ? "Saved to Examination History" : "Save Notes & Add to History"}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
