import { ChecklistItem, MandatoryPhoto, VehicleType } from "./types";

interface SectionDef {
  name: string;
  items: string[];
}

const motorcycleSections: SectionDef[] = [
  {
    name: "Bike Identity",
    items: [
      "Verify VIN on frame matches documents",
      "Verify engine number matches documents",
      "Check model name badge/sticker",
      "Confirm color matches order specification",
      "Check manufacturing date on frame",
    ],
  },
  {
    name: "Exterior Condition",
    items: [
      "Check fuel tank for scratches or dents",
      "Inspect side panels for damage",
      "Check seat condition and mounting",
      "Inspect exhaust pipe and heat shield",
      "Check front fender for cracks or scratches",
      "Check rear fender condition",
      "Inspect handlebars and grips",
      "Check mirrors for clarity and mounting",
      "Inspect footpegs and brackets",
    ],
  },
  {
    name: "Wheels & Tyres",
    items: [
      "Check front tyre condition and pressure",
      "Check rear tyre condition and pressure",
      "Inspect front wheel spokes/rim",
      "Inspect rear wheel spokes/rim",
      "Check front axle nut torque",
      "Check rear axle nut torque",
      "Verify tyre brand matches specification",
    ],
  },
  {
    name: "Suspension & Chassis",
    items: [
      "Check front fork for oil leaks",
      "Test front fork compression and rebound",
      "Check rear shock absorber",
      "Inspect frame for cracks or damage",
      "Check swingarm pivot",
      "Inspect steering head bearing play",
    ],
  },
  {
    name: "Brakes",
    items: [
      "Check front brake lever feel and travel",
      "Check rear brake pedal feel and travel",
      "Inspect front brake disc condition",
      "Inspect rear brake disc condition",
      "Check front brake caliper for leaks",
      "Check rear brake caliper for leaks",
      "Verify brake fluid level (front)",
      "Verify brake fluid level (rear)",
      "Check ABS sensor wiring",
    ],
  },
  {
    name: "Engine & Controls",
    items: [
      "Start engine and check for abnormal sounds",
      "Check idle speed stability",
      "Verify smooth throttle response",
      "Check clutch lever operation",
      "Test gear shifting (all gears)",
      "Check oil level",
      "Inspect coolant level",
      "Check for fluid leaks under engine",
      "Verify chain tension and lubrication",
      "Check chain sprocket wear",
    ],
  },
  {
    name: "Electrical System",
    items: [
      "Test headlight (low beam)",
      "Test headlight (high beam)",
      "Test front turn signals (left & right)",
      "Test rear turn signals (left & right)",
      "Test tail light",
      "Test brake light (front lever)",
      "Test brake light (rear pedal)",
      "Test horn",
      "Check battery terminals",
      "Test kill switch",
    ],
  },
  {
    name: "Instrument Cluster",
    items: [
      "Verify speedometer works",
      "Verify odometer reads near zero",
      "Check all warning lights on startup",
      "Test fuel gauge",
      "Check trip meter functionality",
      "Verify gear indicator display",
    ],
  },
  {
    name: "Accessories & Documents",
    items: [
      "Verify toolkit is included",
      "Check owner's manual is present",
      "Verify warranty card/booklet",
      "Check both keys provided",
      "Verify registration documents",
      "Check insurance documents",
      "Verify service booklet",
      "Check for any free accessories promised",
    ],
  },
];

const carSections: SectionDef[] = [
  {
    name: "Vehicle Identity & Documents",
    items: [
      "Verify VIN on windshield & B-pillar matches invoice/Form 22",
      "Verify engine number matches invoice and registration documents",
      "Check manufacturing month & year (VIN code and tyre DOT date)",
      "Confirm variant badges (e.g., GT / DSG) and color match booking",
      "Verify both smart/remote keys and physical key blades work",
      "Check owner's manual, warranty booklet, and service book",
      "Verify PUC, registration, and insurance documents",
      "Check Fastag, HSRP plates, and accessories invoice",
    ],
  },
  {
    name: "Exterior & Body Panels",
    items: [
      "Inspect paint finish in daylight for swirls, touch-ups, or mismatch",
      "Check panel gaps & alignment (bonnet, doors, fenders, boot lid)",
      "Inspect front and rear bumpers for scuffs or loose fitment",
      "Test all doors, handles, and keyless entry request sensors",
      "Inspect windshield and window glass for scratches, chips, or distortion",
      "Test ORVMs (power fold, electric adjust, turn indicators)",
      "Inspect sunroof glass, rubber beading, tilt/slide operation, and drains",
      "Check front/rear wiper blades, washer jets, and roof rails/antenna",
      "Inspect underbody cladding, mudflaps, and lower sills for scrapes",
    ],
  },
  {
    name: "Wheels, Tyres & Brakes",
    items: [
      "Verify all 4 tyres match brand, size, and recent DOT manufacturing week",
      "Check tyre tread depth, sidewalls for bulges/cuts, and TPMS pressure",
      "Inspect alloy wheels for curb rash, scratches, or missing valve caps",
      "Check wheel lug nuts/bolts and locking wheel nut key (if equipped)",
      "Inspect brake discs for abnormal scoring and check caliper condition",
      "Verify spare wheel condition, jack, wheel spanner, and tow hook in boot",
    ],
  },
  {
    name: "Engine Bay & Fluids",
    items: [
      "Inspect engine bay for oil/coolant leaks, loose hoses, or rodent marks",
      "Check engine oil level and clarity on dipstick",
      "Check coolant level in expansion tank (between MIN and MAX)",
      "Check brake fluid reservoir level and cap seal",
      "Check windshield washer fluid level",
      "Inspect battery terminals for corrosion, tight fitment, and date",
      "Check bonnet prop/hydraulic struts and under-bonnet insulation pad",
    ],
  },
  {
    name: "Engine, DSG & Drivetrain",
    items: [
      "Cold start engine and listen for abnormal knocks, rattles, or squeals",
      "Check idle stability and absence of excessive cabin vibration",
      "Test DSG/automatic selector (P-R-N-D-S) and manual/paddle shifts",
      "Check smooth forward and reverse creep without jerks or clunks",
      "Test parking brake / electronic hold and Hill Hold function",
      "Verify smooth EPS steering lock-to-lock with no clicks or whining",
      "Check exhaust note and tailpipe for excessive smoke or soot",
    ],
  },
  {
    name: "Cabin & Interior",
    items: [
      "Inspect dashboard, door pads, and center console for scratches or rattles",
      "Check seat upholstery, stitching, and bolster condition",
      "Test front seat height, recline, and lumbar adjustments",
      "Test front seat ventilation / cooling (if equipped)",
      "Check 60:40 rear seat folding, headrests, and ISOFIX mounts",
      "Test all seatbelts for smooth retraction, locking, and buckle chime",
      "Inspect roof liner, sunvisors, vanity mirrors, and cabin grab handles",
      "Check cooled glovebox, center armrest, cupholders, and floor mats",
      "Verify boot parcel shelf, boot lamp, 12V socket, and luggage hooks",
    ],
  },
  {
    name: "Climate Control & Infotainment",
    items: [
      "Test AC cooling performance at lowest temperature and max fan speed",
      "Test auto climate control, rear AC vents, and front/rear defoggers",
      "Test infotainment touchscreen responsiveness and all audio speakers",
      "Verify Bluetooth, Wireless CarPlay / Android Auto, and USB-C ports",
      "Test wireless phone charging pad (if equipped)",
      "Test reverse parking camera guidelines and front/rear parking sensors",
      "Test steering-mounted audio, cruise control, and voice controls",
    ],
  },
  {
    name: "Instrument Cluster & Electricals",
    items: [
      "Verify digital cockpit pixels and zero warning lights after startup",
      "Verify odometer reading is delivery-appropriate",
      "Test headlights (DRLs, low/high beam, auto headlamp, fog/cornering)",
      "Test turn indicators, hazard lights, and interior ambient lighting",
      "Test tail lamps, brake lights, high-mount stop lamp, and reverse lights",
      "Test all power windows (one-touch up/down, anti-pinch) and child locks",
      "Test horn, central locking, and auto-dimming IRVM",
    ],
  },
  {
    name: "Accessories & Delivery Kit",
    items: [
      "Verify warning triangle, first-aid kit, and puncture/inflator kit",
      "Check mud flaps, floor mats, and any promised dealer accessories",
      "Confirm fuel level is sufficient to reach the nearest fuel station",
    ],
  },
];

const SECTIONS_BY_TYPE: Record<VehicleType, SectionDef[]> = {
  motorcycle: motorcycleSections,
  car: carSections,
};

const MANDATORY_PHOTOS_BY_TYPE: Record<VehicleType, Omit<MandatoryPhoto, "photoKey">[]> = {
  motorcycle: [
    { id: "mp-front", label: "Front View", description: "Full front view of the motorcycle" },
    { id: "mp-rear", label: "Rear View", description: "Full rear view of the motorcycle" },
    { id: "mp-left", label: "Left Side", description: "Full left side profile" },
    { id: "mp-right", label: "Right Side", description: "Full right side profile" },
    { id: "mp-chassis", label: "Chassis Number", description: "Close-up of chassis/VIN plate" },
    { id: "mp-odometer", label: "Odometer", description: "Close-up of odometer reading" },
  ],
  car: [
    { id: "mp-front", label: "Front View", description: "Full front view including bumper, grille & headlamps" },
    { id: "mp-rear", label: "Rear View", description: "Full rear view including boot, tail lamps & bumper" },
    { id: "mp-left", label: "Left Side", description: "Full left side profile and panel alignment" },
    { id: "mp-right", label: "Right Side", description: "Full right side profile and panel alignment" },
    { id: "mp-vin", label: "VIN / Chassis Plate", description: "Close-up of VIN plate on windshield or B-pillar" },
    { id: "mp-odometer", label: "Odometer & Cluster", description: "Instrument cluster powered on showing odometer" },
    { id: "mp-engine", label: "Engine Bay", description: "Clear overview of engine bay & fluid reservoirs" },
    { id: "mp-interior", label: "Interior & Boot", description: "Front cabin dashboard or boot with spare wheel" },
  ],
};

export function getDefaultChecklist(vehicleType: VehicleType = "motorcycle"): ChecklistItem[] {
  let idx = 0;
  return SECTIONS_BY_TYPE[vehicleType].flatMap((section) =>
    section.items.map((desc) => ({
      id: `${vehicleType}-item-${idx++}`,
      section: section.name,
      description: desc,
      status: "pending" as const,
      comment: "",
      photoKey: null,
    })),
  );
}

export function getSectionNames(vehicleType: VehicleType = "motorcycle"): string[] {
  return SECTIONS_BY_TYPE[vehicleType].map((s) => s.name);
}

export function getDefaultMandatoryPhotos(vehicleType: VehicleType = "motorcycle"): MandatoryPhoto[] {
  return MANDATORY_PHOTOS_BY_TYPE[vehicleType].map((photo) => ({
    ...photo,
    photoKey: null,
  }));
}
