// Equipment catalogue from "OAGITECH Company Equipment & Tools Master List": 12 categories, 87 types.
// The PDF is a planning list, not an inventory, so NO assets are seeded here (regions register what they really own).
//
// requires_calibration / requires_inspection are sensible STARTING DEFAULTS (measuring instruments need calibration;
// lifting, diving, pressure and safety kit needs periodic inspection). They are not in the PDF: QA should review them.
export const CATEGORIES: { code: string; name: string; types: string[] }[] = [
  { code: "EQ-01", name: "NDT Inspection", types: ["Ultrasonic Flaw Detector", "Thickness Gauge", "PAUT Machine", "TOFD Equipment", "Magnetic Particle Testing Kit", "Dye Penetrant Testing Kit", "Hardness Tester", "PMI Analyzer"] },
  { code: "EQ-02", name: "Calibration", types: ["Pressure Calibrator", "Deadweight Tester", "Digital Multimeter", "Multifunction Calibrator", "Temperature Calibrator", "Dry Block Calibrator", "Torque Tester", "Calibration Weights"] },
  { code: "EQ-03", name: "Equipment, Tools & PPE Inspection", types: ["Inspection Gauges", "Vernier Caliper", "Micrometer", "Insulation Tester", "Earth Tester", "Load Measuring Instruments", "PPE Inspection Kits"] },
  { code: "EQ-04", name: "Lifting Equipment Inspection", types: ["Load Cell", "Dynamometer", "Crane Test Weights", "Sling Inspection Gauges", "Wire Rope Gauge", "Laser Distance Meter", "Measuring Tape"] },
  { code: "EQ-05", name: "Underwater NDT Inspection", types: ["Underwater UT Thickness Gauge", "Underwater MPI Kit", "Underwater Camera", "Underwater Video System", "CP Potential Meter", "Underwater Lighting", "ROV"] },
  { code: "EQ-06", name: "Commercial Diving", types: ["Surface-Supplied Diving System", "Air Compressor", "Air Storage Cylinders", "Diving Helmets", "Umbilicals", "Communication System", "Diver Recovery Equipment"] },
  { code: "EQ-07", name: "Hydrostatic & Pressure Testing", types: ["Hydrotest Pump", "Pressure Gauges", "Digital Pressure Recorder", "Test Manifold", "High-Pressure Hoses", "Pressure Relief Valve", "Test Blinds"] },
  { code: "EQ-08", name: "QA/QC Inspection", types: ["Welding Gauge", "Fillet Weld Gauge", "Coating Thickness Gauge", "Surface Profile Gauge", "Holiday Detector", "Borescope", "Laser Level"] },
  { code: "EQ-09", name: "HSE & Safety", types: ["Multi-Gas Detector", "Oxygen Meter", "Noise Meter", "Lux Meter", "Heat Stress Monitor", "Fire Extinguishers", "First Aid Kit", "Rescue Equipment"] },
  { code: "EQ-10", name: "Training & Examination", types: ["Computers", "Projector", "Training Simulator", "Practical Training Equipment", "Examination Tablets", "CCTV", "Biometric Attendance Device"] },
  { code: "EQ-11", name: "IT & Administration", types: ["Server", "NAS Storage", "Desktop Computers", "Laptops", "Printers", "QR Code Scanners", "Label Printers", "Network Equipment"] },
  { code: "EQ-12", name: "General Tools", types: ["Hand Tools", "Power Tools", "Toolboxes", "Extension Cables", "Portable Lighting", "Measuring Instruments"] },
];

export const NEEDS_CALIBRATION = new Set([
  "Ultrasonic Flaw Detector", "Thickness Gauge", "PAUT Machine", "TOFD Equipment", "Hardness Tester", "PMI Analyzer",
  "Pressure Calibrator", "Deadweight Tester", "Digital Multimeter", "Multifunction Calibrator", "Temperature Calibrator", "Dry Block Calibrator", "Torque Tester", "Calibration Weights",
  "Inspection Gauges", "Vernier Caliper", "Micrometer", "Insulation Tester", "Earth Tester", "Load Measuring Instruments",
  "Load Cell", "Dynamometer", "Crane Test Weights", "Laser Distance Meter",
  "Underwater UT Thickness Gauge", "CP Potential Meter",
  "Pressure Gauges", "Digital Pressure Recorder",
  "Welding Gauge", "Fillet Weld Gauge", "Coating Thickness Gauge", "Surface Profile Gauge", "Holiday Detector",
  "Multi-Gas Detector", "Oxygen Meter", "Noise Meter", "Lux Meter", "Heat Stress Monitor", "Measuring Instruments",
]);

export const NEEDS_INSPECTION = new Set([
  "ROV",
  "Surface-Supplied Diving System", "Air Compressor", "Air Storage Cylinders", "Diving Helmets", "Umbilicals", "Communication System", "Diver Recovery Equipment",
  "Hydrotest Pump", "Test Manifold", "High-Pressure Hoses", "Pressure Relief Valve", "Test Blinds",
  "Fire Extinguishers", "First Aid Kit", "Rescue Equipment", "Crane Test Weights",
  "Power Tools", "Extension Cables", "Portable Lighting",
]);

/** Consumable / bulk kit that is counted rather than tracked unit by unit. */
export const QUANTITY_TRACKED = new Set(["Hand Tools", "Toolboxes", "Extension Cables", "First Aid Kit", "Measuring Tape", "Test Blinds"]);
