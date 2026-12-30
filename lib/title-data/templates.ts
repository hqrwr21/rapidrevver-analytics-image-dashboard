export type TemplateName = "products" | "fitment" | "vehicles" | "titles" | "bulk";

export const TITLE_TEMPLATES: Record<TemplateName, { filename: string; csv: string }> = {
  products: {
    filename: "products-template.csv",
    csv: [
      "VPN,Brand,Category,Size,Color/Finish,Material,Pack,Mounting,Description",
      "49514BLK,Fuel Rider,Wheel Cover,14 Inch,Gloss Black,ABS Plastic,Set of 4,Snap-On,5 Split Spoke Wheel Cover",
      "49615S,OxGord,Wheel Cover,15 Inch,Silver,ABS Plastic,Set of 4,,5 V-Spoke Wheel Cover",
      "56417GB,MotorUp America,Wheel Cover,17 Inch,Gloss Black,ABS Plastic,Set of 4,,Wheel Cover",
      "CAB17,Cabrillo,Wheel Cover,17 Inch,Black,ABS Plastic,Set of 4,,Wheel Cover",
    ].join("\r\n") + "\r\n",
  },
  fitment: {
    filename: "fitment-template.csv",
    csv: [
      "Part,Make,Model,Submodel,Years",
      "49514BLK,Mitsubishi,Mirage,ES,2017-2024",
      "49615S,Nissan,Versa,,2012-2019",
      "56417GB,Chevrolet,Trax,LS,2024-2025",
    ].join("\r\n") + "\r\n",
  },
  vehicles: {
    filename: "vehicles-template.csv",
    csv: [
      "Year,Make,Model,VehicleType,Submodel,BodyType",
      "2017,Mitsubishi,Mirage,Car,ES,Sedan",
      "2012,Nissan,Versa,Car,S,Sedan",
      "2024,Chevrolet,Trax,SUV,LS,Sport Utility",
    ].join("\r\n") + "\r\n",
  },
  titles: {
    filename: "existing-titles-template.csv",
    csv: [
      "Brand,SKU,Marketplace,Title",
      "Fuel Rider,49514BLK,Amazon,\"Fuel Rider 14\"\" Gloss Black Wheel Cover for 2017-2024 Mitsubishi Mirage ES\"",
      "OxGord,49615S,Amazon,OxGord 15\" Silver Wheel Cover for 2012-2019 Nissan Versa",
      "MotorUp America,56417GB,Amazon,MotorUp America 17\" Gloss Black Wheel Cover for 2024-2025 Chevy Trax",
      "Cabrillo,CAB17,Amazon,Cabrillo 17\" Black Wheel Cover for 2024-2025 Chevy Trax",
    ].join("\r\n") + "\r\n",
  },
  bulk: {
    filename: "bulk-request-template.csv",
    csv: [
      "Marketplace,Brand,Marketplace SKU,VPN,Fitment Specific/Universal",
      "Amazon,Fuel Rider,FR-49514BLK,49514BLK,Specific",
      "eBay,OxGord,OX-49615S,49615S,Specific",
      "Walmart,,MU-56417GB,56417GB,Universal",
      "Amazon,Cabrillo,CAB-CAB17,CAB17,Specific",
    ].join("\r\n") + "\r\n",
  },
};

export const BULK_PREVIEW_LIMIT = 40;

export function bulkPreview<T>(rows: T[], limit = BULK_PREVIEW_LIMIT): { shown: T[]; hidden: number } {
  return { shown: rows.slice(0, limit), hidden: Math.max(0, rows.length - limit) };
}

export function commitNotice(mode: "replace" | "append" | "keep-dropped", count: number, kind: string, saved: boolean, configured: boolean): string | null {
  if (!saved) return null;
  const noun = kind === "products" ? "product" : kind === "vehicles" ? "vehicle" : kind === "titles" ? "existing title" : kind;
  const verb = mode === "append" ? "Appended" : mode === "keep-dropped" ? "Replaced and kept dropped" : "Replaced";
  return `${verb} ${count.toLocaleString()} ${noun} rows${configured ? "" : " in this session"}.`;
}
