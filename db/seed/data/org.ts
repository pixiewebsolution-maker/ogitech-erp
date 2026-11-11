// Reference data from the OAGITECH organisation brief: 5 regions, their cities, and the Head Office.
export const REGIONS = [
  { code: "REG-001", short_code: "R1", name: "Eastern Region", sort_order: 1,
    cities: ["Dammam", "Khobar", "Dhahran", "Jubail", "Al Ahsa", "Qatif"] },
  { code: "REG-002", short_code: "R2", name: "Western Region", sort_order: 2,
    cities: ["Jeddah", "Makkah", "Madinah", "Yanbu", "Taif", "Tabuk"] },
  { code: "REG-003", short_code: "R3", name: "Northern Region", sort_order: 3,
    cities: ["Turaif", "Arar", "Rafha", "Sakaka", "Qurayyat", "Hail"] },
  { code: "REG-004", short_code: "R4", name: "Southern Region", sort_order: 4,
    cities: ["Abha", "Khamis Mushait", "Jazan", "Najran", "Al Bahah"] },
  { code: "REG-005", short_code: "R5", name: "Central Region", sort_order: 5,
    cities: ["Riyadh", "Buraydah", "Unaizah", "Al Kharj", "Al Majma'ah"] },
] as const;

export const HEAD_OFFICE = { name: "Head Office – Yanbu" };

// Company-wide settings (region_id NULL). Regions may override individual keys later.
export const DEFAULT_SETTINGS: Record<string, unknown> = {
  "company.profile": {
    name: "OAGI TECH",
    legal_tagline: "Integrated Inspection & Technical Assurance",
    address: "Yanbu, Kingdom of Saudi Arabia",
    email: "info@oagitech.com",
    phone: "+966-505-97-4935",
    website: "www.oagitech.com",
  },
  "finance.currency": "SAR",
  "finance.vat_rate": 0.15,
  "alerts.calibration_warning_days": 30,
  "alerts.inspection_warning_days": 30,
  "alerts.certification_warning_days": 60,
};
