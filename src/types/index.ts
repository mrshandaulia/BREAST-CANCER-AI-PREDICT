export type TumorCategory = "Benign" | "Malignant";

export type TumorSubtype =
  // 4 Benign Subtypes
  | "Adenosis (A)"
  | "Fibroadenoma (F)"
  | "Phyllodes Tumor (PT)"
  | "Tubular Adenoma (TA)"
  // 4 Malignant Subtypes
  | "Ductal Carcinoma (DC)"
  | "Lobular Carcinoma (LC)"
  | "Mucinous Carcinoma (MC)"
  | "Papillary Carcinoma (PC)";

export function localizeTumorCategory(category: TumorCategory | string): string {
  if (category.includes("Malignant")) return "Malignant";
  if (category.includes("Benign")) return "Benign";
  return category;
}

export type MagnificationLevel = "40X" | "100X" | "200X" | "400X" | "Not specified";

export type ModelArchitecture =
  | "Verified CAD System"
  | "ResNet50-HQNN (Best Proposed)"
  | string;

export interface ClassProbability {
  class_name: string;
  percent: number;
}

export interface HistopathologySample {
  id: string;
  patientCode: string;
  sampleCode: string;
  category: TumorCategory;
  subtype: TumorSubtype;
  subtypeCode: "A" | "F" | "PT" | "TA" | "DC" | "LC" | "MC" | "PC";
  magnification: MagnificationLevel;
  stainMethod: "Hematoxylin & Eosin (H&E)" | "Hematoxylin & Eosin (H&E) + Macenko Normalized";
  originalImageUrl: string;
  gradCamHeatmapUrl?: string;
  overlayImageUrl?: string;
  description: string;
  clinicalSignificance: string;
  modelConfidence?: number;
  classProbabilities?: ClassProbability[];
}

export interface InferenceResult {
  scanId: string;
  sample: HistopathologySample;
  predictedSubtype: TumorSubtype;
  predictedCategory: TumorCategory;
  confidenceScore: number;
  modelUsed: ModelArchitecture;
  geminiInterpretation: string;
  timestamp: string;
  pathologistValidation?: {
    verifiedBy: string;
    status: "Approved" | "Revision Needed" | "Pending Review";
    notes: string;
  };
}

export interface ModelComparisonMetric {
  name: string;
  type: "Baseline" | "Hybrid QNN";
  backbone: "ResNet50" | "EfficientNet-B0" | "MobileNetV2" | "VGG16";
  accuracy: number;
  precisionMacro: number;
  recallMacro: number;
  f1ScoreMacro: number;
  aucRoc: number;
  parameters: string;
  trainingTimePerEpoch: string;
}

export interface PatientEMR {
  id: string;
  patientName: string;
  patientId: string;
  nik: string;
  age: number;
  gender: string;
  biopsyDate: string;
  sampleCode: string;
  magnification: MagnificationLevel;
  predictedSubtype: TumorSubtype;
  category: TumorCategory;
  confidence: number;
  gradCamRegion: string;
  pathologistNotes: string[];
  status: string;
}

export interface ChatMessage {
  id: string;
  sender: "user" | "gemini" | "system";
  text: string;
  timestamp: string;
}

export interface HistoryRecord {
  id: string;
  patientName: string;
  medicalRecordNo: string;
  sampleName: string;
  timestamp: string;
  predictedSubtype: TumorSubtype;
  predictedCategory: TumorCategory;
  confidence: number;
  magnification: MagnificationLevel;
  modelUsed: string;
  imageUrl?: string;
  geminiExplanation?: string;
  doctorNotes?: string;
  isRead: boolean;
  status: "Verified" | "Awaiting Evaluation";
}

export interface DoctorProfile {
  name: string;
  title: string;
  sip: string;
  str: string;
  specialty: string;
  institution: string;
  department: string;
  email: string;
  phone: string;
  avatarUrl: string;
  avatarPath?: string;
  bio: string;
}
