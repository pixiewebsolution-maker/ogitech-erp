// Departments (mirror the 12 equipment/department codes from the Equipment & Tools Master List, plus Management),
// the 13 designations and the authorised headcount per region (14 people per region, 70 in total).
export const DEPARTMENTS: { code: string | null; name: string; sort: number }[] = [
  { code: null, name: "Management", sort: 0 },
  { code: "EQ-01", name: "NDT Inspection", sort: 1 },
  { code: "EQ-02", name: "Calibration", sort: 2 },
  { code: "EQ-03", name: "Equipment, Tools & PPE Inspection", sort: 3 },
  { code: "EQ-04", name: "Lifting Equipment Inspection", sort: 4 },
  { code: "EQ-05", name: "Underwater NDT Inspection", sort: 5 },
  { code: "EQ-06", name: "Commercial Diving", sort: 6 },
  { code: "EQ-07", name: "Hydrostatic & Pressure Testing", sort: 7 },
  { code: "EQ-08", name: "QA/QC Inspection", sort: 8 },
  { code: "EQ-09", name: "HSE & Safety", sort: 9 },
  { code: "EQ-10", name: "Training & Examination", sort: 10 },
  { code: "EQ-11", name: "IT & Administration", sort: 11 },
  { code: "EQ-12", name: "General Tools", sort: 12 },
];

export const DESIGNATIONS: { name: string; department: string; role: string; qty: number }[] = [
  { name: "Branch Manager", department: "Management", role: "branch_manager", qty: 1 },
  { name: "Branch Administrator", department: "IT & Administration", role: "branch_admin", qty: 1 },
  { name: "NDT Technician", department: "NDT Inspection", role: "ndt_technician", qty: 1 },
  { name: "Calibration Technician", department: "Calibration", role: "calibration_technician", qty: 1 },
  { name: "Training Coordinator", department: "Training & Examination", role: "training_coordinator", qty: 1 },
  { name: "QA/QC Engineer", department: "QA/QC Inspection", role: "qaqc_engineer", qty: 1 },
  { name: "HSE Officer", department: "HSE & Safety", role: "hse_officer", qty: 1 },
  { name: "NDT Helper", department: "NDT Inspection", role: "field_helper", qty: 1 },
  { name: "Calibration Helper", department: "Calibration", role: "field_helper", qty: 1 },
  { name: "Underwater NDT Inspector", department: "Underwater NDT Inspection", role: "field_inspector", qty: 2 },
  { name: "Equipment, Tools & PPE Inspector", department: "Equipment, Tools & PPE Inspection", role: "field_inspector", qty: 1 },
  { name: "Lifting Equipment Inspector", department: "Lifting Equipment Inspection", role: "field_inspector", qty: 1 },
  { name: "Diving Supervisor", department: "Commercial Diving", role: "field_inspector", qty: 1 },
];
