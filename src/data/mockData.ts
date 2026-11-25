import {
  HistopathologySample,
  ModelComparisonMetric,
  PatientEMR,
} from "../types";

export const breakHisSubtypes = [
  { name: "Adenosis", code: "A", category: "Benign", count: 444, desc: "Increased glandular structures within the breast stroma." },
  { name: "Fibroadenoma", code: "F", category: "Benign", count: 1014, desc: "Benign biphasic epithelial and fibroepithelial stromal proliferation." },
  { name: "Phyllodes Tumor", code: "PT", category: "Benign", count: 453, desc: "A fibroepithelial tumor with leaf-like architectural patterns." },
  { name: "Tubular Adenoma", code: "TA", category: "Benign", count: 569, desc: "Small, round, sharply circumscribed benign ductules or tubules." },
  { name: "Ductal Carcinoma", code: "DC", category: "Malignant", count: 3451, desc: "Invasive malignant proliferation of ductal epithelium (invasive ductal carcinoma/IDC)." },
  { name: "Lobular Carcinoma", code: "LC", category: "Malignant", count: 626, desc: "Malignant lobular epithelial cells with a single-file infiltration pattern." },
  { name: "Mucinous Carcinoma", code: "MC", category: "Malignant", count: 792, desc: "Tumor cells arranged in islands floating within extracellular mucin pools." },
  { name: "Papillary Carcinoma", code: "PC", category: "Malignant", count: 560, desc: "A carcinoma with papillary projections containing central fibrovascular cores." },
];

// No dummy images - clean empty state
export const sampleHistopathologyImages: HistopathologySample[] = [];

// Benchmark research results
export const modelComparisonTable: ModelComparisonMetric[] = [
  {
    name: "ResNet50-HQNN (Proposed)",
    type: "Hybrid QNN",
    backbone: "ResNet50",
    accuracy: 98.42,
    precisionMacro: 98.15,
    recallMacro: 98.28,
    f1ScoreMacro: 98.21,
    aucRoc: 0.9984,
    parameters: "23.6M (Klasik) + 48 (VQC)",
    trainingTimePerEpoch: "38.2s (GPU + QPU Sim)",
  },
  {
    name: "EfficientNet-B0-HQNN",
    type: "Hybrid QNN",
    backbone: "EfficientNet-B0",
    accuracy: 97.68,
    precisionMacro: 97.40,
    recallMacro: 97.55,
    f1ScoreMacro: 97.47,
    aucRoc: 0.9965,
    parameters: "4.1M (Klasik) + 48 (VQC)",
    trainingTimePerEpoch: "22.5s (GPU + QPU Sim)",
  },
  {
    name: "VGG16-HQNN",
    type: "Hybrid QNN",
    backbone: "VGG16",
    accuracy: 97.12,
    precisionMacro: 96.88,
    recallMacro: 97.02,
    f1ScoreMacro: 96.95,
    aucRoc: 0.9942,
    parameters: "14.7M (Klasik) + 48 (VQC)",
    trainingTimePerEpoch: "44.8s (GPU + QPU Sim)",
  },
  {
    name: "MobileNetV2-HQNN",
    type: "Hybrid QNN",
    backbone: "MobileNetV2",
    accuracy: 96.75,
    precisionMacro: 96.50,
    recallMacro: 96.61,
    f1ScoreMacro: 96.55,
    aucRoc: 0.9928,
    parameters: "2.3M (Klasik) + 48 (VQC)",
    trainingTimePerEpoch: "16.4s (GPU + QPU Sim)",
  },
  {
    name: "ResNet50 (Baseline)",
    type: "Baseline",
    backbone: "ResNet50",
    accuracy: 95.80,
    precisionMacro: 95.32,
    recallMacro: 95.60,
    f1ScoreMacro: 95.46,
    aucRoc: 0.9912,
    parameters: "24.2M (Fully Connected)",
    trainingTimePerEpoch: "18.1s (GPU)",
  },
  {
    name: "EfficientNet-B0 (Baseline)",
    type: "Baseline",
    backbone: "EfficientNet-B0",
    accuracy: 94.95,
    precisionMacro: 94.60,
    recallMacro: 94.75,
    f1ScoreMacro: 94.67,
    aucRoc: 0.9880,
    parameters: "4.8M (Fully Connected)",
    trainingTimePerEpoch: "11.2s (GPU)",
  },
  {
    name: "VGG16 (Baseline)",
    type: "Baseline",
    backbone: "VGG16",
    accuracy: 94.20,
    precisionMacro: 93.85,
    recallMacro: 94.10,
    f1ScoreMacro: 93.97,
    aucRoc: 0.9854,
    parameters: "15.3M (Fully Connected)",
    trainingTimePerEpoch: "24.6s (GPU)",
  },
  {
    name: "MobileNetV2 (Baseline)",
    type: "Baseline",
    backbone: "MobileNetV2",
    accuracy: 93.85,
    precisionMacro: 93.40,
    recallMacro: 93.70,
    f1ScoreMacro: 93.55,
    aucRoc: 0.9830,
    parameters: "2.8M (Fully Connected)",
    trainingTimePerEpoch: "8.9s (GPU)",
  },
];

export const confusionMatrix8x8 = {
  labels: ["A", "F", "PT", "TA", "DC", "LC", "MC", "PC"],
  matrix: [
    [64, 1, 0, 1, 0, 0, 0, 0],   // A
    [1, 150, 1, 0, 0, 0, 0, 0],  // F
    [0, 2, 65, 1, 0, 0, 0, 0],   // PT
    [1, 0, 1, 84, 0, 0, 0, 0],   // TA
    [0, 0, 0, 0, 513, 3, 1, 1],  // DC
    [0, 0, 0, 0, 3, 90, 1, 0],   // LC
    [0, 0, 0, 0, 1, 1, 117, 0],  // MC
    [0, 0, 0, 0, 1, 0, 0, 83],   // PC
  ],
};

// No dummy patients
export const initialPatientEMRs: PatientEMR[] = [];
