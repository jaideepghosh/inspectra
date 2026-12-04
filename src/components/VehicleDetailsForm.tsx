import { useState } from "react";
import { VehicleDetails, VehicleType } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ChevronRight, ArrowLeft } from "lucide-react";

interface VehicleDetailsFormProps {
  vehicleType: VehicleType;
  initial: VehicleDetails;
  onDraftChange?: (details: VehicleDetails) => void;
  onSubmit: (details: VehicleDetails) => void;
  onBack: () => void;
}

type EditableFieldKey = Exclude<keyof VehicleDetails, "vehicleType" | "brand" | "model">;

interface FieldConfig {
  key: EditableFieldKey;
  label: string;
  placeholder: string;
  required?: boolean;
}

const FIELDS_BY_TYPE: Record<VehicleType, FieldConfig[]> = {
  motorcycle: [
    {
      key: "vin",
      label: "VIN / Chassis Number",
      placeholder: "e.g. MLATFK227R5000123",
      required: true,
    },
    {
      key: "engineNumber",
      label: "Engine Number",
      placeholder: "e.g. TR400E-00123",
      required: true,
    },
    { key: "odometer", label: "Odometer Reading (km)", placeholder: "e.g. 5" },
    { key: "color", label: "Color", placeholder: "e.g. Phantom Black" },
    {
      key: "dealerName",
      label: "Dealer Name",
      placeholder: "e.g. Triumph Mumbai",
      required: true,
    },
  ],
  car: [
    {
      key: "vin",
      label: "VIN / Chassis Number",
      placeholder: "e.g. MEXA26CW9RT000123",
      required: true,
    },
    {
      key: "engineNumber",
      label: "Engine Number",
      placeholder: "e.g. DADA-123456",
      required: true,
    },
    { key: "odometer", label: "Odometer Reading (km)", placeholder: "e.g. 18" },
    { key: "color", label: "Color", placeholder: "e.g. Carbon Steel Grey" },
    {
      key: "dealerName",
      label: "Dealer Name",
      placeholder: "e.g. Volkswagen Downtown",
      required: true,
    },
  ],
};

const VehicleDetailsForm = ({
  vehicleType,
  initial,
  onDraftChange,
  onSubmit,
  onBack,
}: VehicleDetailsFormProps) => {
  const [form, setForm] = useState<VehicleDetails>({
    ...initial,
    vehicleType,
  });

  const update = (key: EditableFieldKey, value: string) => {
    setForm((prev) => {
      const next = { ...prev, vehicleType, [key]: value };
      onDraftChange?.(next);
      return next;
    });
  };

  const canSubmit =
    form.vin.trim() !== "" &&
    form.engineNumber.trim() !== "" &&
    form.dealerName.trim() !== "";

  const isCar = vehicleType === "car";
  const fields = FIELDS_BY_TYPE[vehicleType];

  return (
    <div className="min-h-screen px-4 py-6 animate-slide-up">
      <button
        onClick={onBack}
        className="flex items-center text-muted-foreground mb-6 text-sm"
      >
        <ArrowLeft className="w-4 h-4 mr-1" /> Back
      </button>

      <h2 className="text-xl font-display font-bold text-foreground mb-1">
        {isCar ? "CAR DETAILS" : "BIKE DETAILS"}
      </h2>
      <p className="text-sm text-muted-foreground mb-6">
        Enter the {isCar ? "car" : "motorcycle"} information from documents.
      </p>

      <div className="bg-card rounded-lg border border-border p-4 mb-4">
        <p className="text-xs font-display text-primary mb-1">BRAND & MODEL</p>
        <p className="text-base font-semibold text-foreground">{form.model}</p>
        {form.brand && (
          <p className="text-sm text-muted-foreground mt-0.5">{form.brand}</p>
        )}
      </div>

      <div className="space-y-4">
        {fields.map(({ key, label, placeholder, required }) => (
          <div key={key}>
            <Label
              htmlFor={`vehicle-field-${key}`}
              className="text-xs text-muted-foreground mb-1.5 block"
            >
              {label} {required && <span className="text-primary">*</span>}
            </Label>
            <Input
              id={`vehicle-field-${key}`}
              value={form[key]}
              onChange={(e) => update(key, e.target.value)}
              placeholder={placeholder}
              className="h-12 bg-secondary border-border text-foreground placeholder:text-muted-foreground"
            />
          </div>
        ))}
      </div>

      <Button
        onClick={() => onSubmit(form)}
        disabled={!canSubmit}
        className="w-full h-14 mt-8 text-base font-display font-semibold"
        size="lg"
      >
        START INSPECTION
        <ChevronRight className="w-5 h-5 ml-2" />
      </Button>
    </div>
  );
};

export default VehicleDetailsForm;
