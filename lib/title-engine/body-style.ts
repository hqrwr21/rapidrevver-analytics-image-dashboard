const PASSENGER_STYLES = ["Sedan", "Coupe", "Hatchback", "Wagon", "Convertible", "Hardtop", "Targa", "Limousine", "Hearse"] as const;

/** Listing wording for one vehicle row. Blank means the body style is missing or unclear. */
export function listingBodyStyle(bodyType: string, vehicleType: string): string {
  const body = bodyType.trim();
  const lower = body.toLowerCase();
  if (!body || /^(u\/k|unknown|n\/a|-)$/i.test(body)) {
    const kind = vehicleType.trim().toLowerCase();
    if (!kind || kind === "car") return "";
    if (kind.includes("suv") || kind.includes("sport utility")) return "SUV";
    if (kind.includes("van")) return "Van";
    if (kind.includes("truck")) return "Truck";
    return "";
  }
  if (lower.includes("sport utility") || /\bsuv\b/.test(lower)) return "SUV";
  for (const style of PASSENGER_STYLES) {
    if (new RegExp(`\\b${style}\\b`, "i").test(body)) return style;
  }
  if (lower.includes("cargo van")) return "Cargo Van";
  if (lower.includes("passenger van")) return "Passenger Van";
  if (lower.includes("step van")) return "Step Van";
  if (lower.includes("van")) return "Van";
  if (lower.includes("extended crew cab")) return "Extended Crew Cab";
  if (lower.includes("crew cab pickup")) return "Crew Cab";
  if (lower.includes("extended cab pickup")) return "Extended Cab";
  if (lower.includes("standard cab pickup")) return "Standard Cab";
  if (lower.includes("pickup")) return "Pickup";
  if (lower.includes("motorhome")) return "Motorhome";
  if (/\bbus\b/.test(lower)) return "Bus";
  if (vehicleType.toLowerCase().includes("truck") || /truck|chassis|cutaway|glider|cab/.test(lower)) return "Truck";
  return "";
}

function styleParent(style: string): string {
  if (!style) return "";
  if ((PASSENGER_STYLES as readonly string[]).includes(style)) return "";
  if (style === "SUV") return "SUV";
  if (style.includes("Van")) return "Van";
  if (style === "Pickup" || style.endsWith("Cab")) return "Pickup";
  if (style === "Truck") return "Truck";
  return style;
}

export function modelRepeatsStyle(model: string, style: string): boolean {
  if (!style) return false;
  return new RegExp(`\\b${style.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i").test(model);
}

/** One style when the fitment agrees. A shared parent when styles differ inside one family. Mixed passenger styles stay blank. */
export function combinedBodyStyle(styles: string[]): string {
  const unique = [...new Set(styles.filter(Boolean))];
  if (unique.length === 0) return "";
  if (unique.length === 1) return unique[0];
  const parents = [...new Set(unique.map(styleParent))];
  if (parents.length === 1) return parents[0];
  if (parents.every(Boolean)) return parents.sort((a, b) => a.localeCompare(b)).join("/");
  return "";
}

export function pluralKind(kind: string): string {
  if (kind === "SUV") return "SUVs";
  if (kind === "Bus") return "Buses";
  if (kind.endsWith("s")) return kind;
  return `${kind}s`;
}
