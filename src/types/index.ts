// ─── Core ID Types ────────────────────────────────────────────────────────────
export type ComponentInstanceId = string;
export type PinId = string;
export type NetId = string;
export type WireId = string;
export type ProjectId = string;
export type SheetId = string;
export type TemplateId = string;

// ─── Pin Types ────────────────────────────────────────────────────────────────
export type PinType =
  | 'POWER'
  | 'GROUND'
  | 'SIGNAL_IN'
  | 'SIGNAL_OUT'
  | 'SIGNAL_BIDIR'
  | 'ANALOG_IN'
  | 'ANALOG_OUT'
  | 'PASSIVE'
  | 'NC'
  | 'ANY';

export type PinProtocol =
  | 'UART_TX' | 'UART_RX'
  | 'I2C_SDA' | 'I2C_SCL'
  | 'SPI_MOSI' | 'SPI_MISO' | 'SPI_SCK' | 'SPI_CS'
  | 'CAN_H' | 'CAN_L'
  | 'PWM'
  | 'ADC'
  | 'GPIO'
  | 'POWER_IN' | 'POWER_OUT'
  | 'GND'
  | 'NONE';

// ─── Pin Definition (on a component definition) ──────────────────────────────
export interface PinDefinition {
  id: PinId;
  label: string;
  type: PinType;
  protocol?: PinProtocol;
  /** Position relative to component body, in schematic grid units */
  x: number;
  y: number;
  /** Direction the pin stub points: 'left'|'right'|'up'|'down' */
  direction?: 'left' | 'right' | 'up' | 'down';
  /** Whether this pin MUST be connected for a valid design */
  required?: boolean;
  /** For I2C devices, their default address */
  i2cAddress?: number;
}

// ─── Component Category ───────────────────────────────────────────────────────
export type ComponentCategory =
  | 'Altimeters'
  | 'Recovery'
  | 'Power'
  | 'Compute'
  | 'Sensors'
  | 'Communications'
  | 'Actuation'
  | 'Connectivity'
  | 'Passives';

// ─── Editable Property Definition ─────────────────────────────────────────────
export interface PropertyDefinition {
  key: string;
  label: string;
  type: 'text' | 'number' | 'select' | 'boolean';
  unit?: string;
  defaultValue: string | number | boolean;
  options?: string[];
  min?: number;
  max?: number;
  step?: number;
}

// ─── Electrical behaviour beyond simple supply loads ─────────────────────────
/** Two pins joined by a conductor: a switch, fuse, connector or shunt. */
export interface ThroughPath {
  a: PinId;
  b: PinId;
  ohm: number;
}

export type SwitchKind = 'latching' | 'pull-pin';

/** Where a part's numbers came from. */
export interface SpecSource {
  kind: 'published' | 'typical';
  label: string;
  url?: string;
}

// ─── Component Definition (catalog entry) ────────────────────────────────────
export interface ComponentDefinition {
  /** Self-contained: has its own battery and needs no wiring */
  standalone?: boolean;
  /** On the ARC 2027 approved scoring altimeter list (rule 4.6) */
  arcScoring?: boolean;
  /** Listens for a radio signal, so it could be commanded in flight (rule 4.11) */
  radioReceive?: boolean;
  /** Transmits */
  radioTransmit?: boolean;
  through?: ThroughPath[];
  switchKind?: SwitchKind;
  /** The part only runs while these two pins are joined (altimeter switch terminals) */
  enablePins?: [PinId, PinId];
  /** Indicator with its own series resistor */
  lamp?: { a: PinId; b: PinId; vf: number; ohm: number };
  /** Battery internal resistance in ohms */
  internalOhm?: number;
  specSource?: SpecSource;
  id: string;
  name: string;
  category: ComponentCategory;
  subcategory?: string;
  description: string;
  /** Reference designator prefix, e.g. "U", "R", "C", "BT" */
  refPrefix: string;
  pins: PinDefinition[];
  /** Schematic symbol width in grid units */
  width: number;
  /** Schematic symbol height in grid units */
  height: number;
  /** Nominal operating voltage in V */
  nominalVoltageV?: number;
  /** Minimum operating voltage in V */
  minVoltageV?: number;
  /** Maximum operating voltage in V */
  maxVoltageV?: number;
  /** Nominal supply current draw in mA */
  nominalCurrentMa?: number;
  /** Maximum/peak supply current in mA */
  maxCurrentMa?: number;
  /** Output/supply current capacity in mA (for sources/regulators) */
  outputCurrentMa?: number;
  /** Source voltage (for batteries/regulators) */
  outputVoltageV?: number;
  /** Battery capacity in mAh */
  capacityMah?: number;
  /** Component mass in grams */
  massGrams: number;
  /** Estimated unit cost in USD */
  costUsd?: number;
  /** Supported communication interfaces */
  interfaces?: PinProtocol[];
  /** Free-form tags for search */
  tags: string[];
  /** Editable instance properties beyond the defaults */
  editableProps: PropertyDefinition[];
  /** Whether this is a power source */
  isSource?: boolean;
  /** Whether this is a voltage regulator */
  isRegulator?: boolean;
  /** Regulator efficiency (0–1) */
  regulatorEfficiency?: number;
  /** Regulator input voltage range */
  regulatorInputMinV?: number;
  regulatorInputMaxV?: number;
  /** Regulator output voltage */
  regulatorOutputV?: number;
  /** Regulator dropout voltage */
  regulatorDropoutV?: number;
  /** Symbol style for rendering */
  symbolStyle?: 'ic' | 'battery' | 'resistor' | 'capacitor' | 'diode' | 'transistor' | 'connector' | 'generic';
}

/** Physical placement in millimetres. u runs along the sled, v across it. */
export interface BenchPlacement {
  u: number;
  v: number;
  rot: 0 | 90 | 180 | 270;
  /** 1 is the top face of the sled, -1 the underside */
  side: 1 | -1;
}

// ─── Component Instance (placed on sheet) ────────────────────────────────────
export interface ComponentInstance {
  /** Where the part physically sits */
  bench?: BenchPlacement;
  id: ComponentInstanceId;
  definitionId: string;
  /** Reference designator, e.g. "U1", "R3" */
  refDes: string;
  x: number;
  y: number;
  rotation: number; // 0 | 90 | 180 | 270
  /** Overridden property values */
  properties: Record<string, string | number | boolean>;
  /** Resolved pin positions (computed, not stored) */
  // pins resolved at render time
}

// ─── Wire Segment ─────────────────────────────────────────────────────────────
export interface WireSegment {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

// ─── Wire ─────────────────────────────────────────────────────────────────────
export interface Wire {
  id: WireId;
  netId: NetId;
  segments: WireSegment[];
  /** Connected pin endpoint A */
  pinA?: { componentId: ComponentInstanceId; pinId: PinId };
  /** Connected pin endpoint B */
  pinB?: { componentId: ComponentInstanceId; pinId: PinId };
}

// ─── Net ──────────────────────────────────────────────────────────────────────
export interface Net {
  id: NetId;
  name: string;
  /** All (componentId, pinId) pairs in this net */
  pins: Array<{ componentId: ComponentInstanceId; pinId: PinId }>;
  /** Inferred voltage from connected sources, null if unknown */
  inferredVoltageV: number | null;
  /** Whether this net is a power supply net */
  isPower: boolean;
  /** Whether this net is ground */
  isGround: boolean;
}

// ─── Net Label ────────────────────────────────────────────────────────────────
export interface NetLabel {
  id: string;
  x: number;
  y: number;
  name: string;
  netId?: NetId;
}

// ─── Junction (where wires cross and connect) ─────────────────────────────────
export interface Junction {
  id: string;
  x: number;
  y: number;
}

// ─── Circuit Sheet ────────────────────────────────────────────────────────────
export interface CircuitSheet {
  id: SheetId;
  name: string;
  components: ComponentInstance[];
  wires: Wire[];
  netLabels: NetLabel[];
  junctions: Junction[];
}

// ─── Project Settings ─────────────────────────────────────────────────────────
/** Which rulebook the design is checked against. */
export type RuleSet = 'arc2027' | 'sport' | 'ground';

export interface RocketConfig {
  noseLengthMm: number;
  /** Payload section, where the eggs and avionics ride */
  upperOdMm: number;
  upperLengthMm: number;
  transitionLengthMm: number;
  lowerOdMm: number;
  lowerLengthMm: number;
  finCount: number;
  finRootMm: number;
  finTipMm: number;
  finSpanMm: number;
  finSweepMm: number;
  /** Empty airframe: tubes, nose, fins, recovery gear. No motor, eggs or electronics */
  airframeMassG: number;
  ballastG: number;
  eggCount: number;
  eggMassG: number;
  bayLengthMm: number;
  ventCount: number;
  ventDiameterIn: number;
  motorId: string;
  motorDelayS: number;
  chuteDiameterCm: number;
  chuteCd: number;
  dragCd: number;
  /** Chute Release opening height, used when one is on board */
  releaseAltFt: number;
}

export interface LaunchSite {
  tempC: number;
  elevationM: number;
  windMs: number;
  railLengthM: number;
  targetFt: number;
}

export interface FlightRecord {
  id: string;
  date: string;
  altitudeFt: number;
  durationS: number;
  eggsIntact: boolean;
  /** Counts toward the ARC qualification score */
  qualifying: boolean;
  liftoffMassG?: number;
  tempC?: number;
  windMs?: number;
  motorId?: string;
  notes?: string;
}

export interface ProjectSettings {
  /** Target operating duration in hours */
  targetRuntimeHours: number;
  /** Required battery reserve percentage (0–100) */
  batteryReservePercent: number;
  /** Nominal bus voltage in V */
  nominalBusVoltageV: number;
  /** Maximum desired avionics mass in grams */
  maxMassGrams: number;
  /** Total power budget in W */
  powerBudgetW: number;
}

// ─── Project ──────────────────────────────────────────────────────────────────
export interface Project {
  id: ProjectId;
  name: string;
  description: string;
  author: string;
  createdAt: string; // ISO
  modifiedAt: string; // ISO
  schemaVersion: number;
  sheets: CircuitSheet[];
  settings: ProjectSettings;
  ruleSet: RuleSet;
  rocket: RocketConfig;
  site: LaunchSite;
  flights: FlightRecord[];
  /** Ticked preflight items */
  checklist: Record<string, boolean>;
  /** Small picture of the bench for the project list. Never exported */
  thumb?: string;
  /** Cached statistics for dashboard display */
  stats?: ProjectStats;
}

export interface ProjectStats {
  componentCount: number;
  netCount: number;
  errorCount: number;
  warningCount: number;
  totalMassGrams: number;
  estimatedRuntimeHours: number | null;
}

// ─── Analysis ─────────────────────────────────────────────────────────────────
export interface PowerSourceAnalysis {
  componentId: ComponentInstanceId;
  refDes: string;
  name: string;
  voltageV: number;
  capacityMah: number | null;
  /** Nominal current drawn from this source */
  nominalCurrentMa: number;
  peakCurrentMa: number;
  utilizationPercent: number;
}

export interface RegulatorAnalysis {
  componentId: ComponentInstanceId;
  refDes: string;
  name: string;
  inputVoltageV: number | null;
  outputVoltageV: number;
  nominalOutputCurrentMa: number;
  maxOutputCurrentMa: number;
  utilizationPercent: number;
  efficiencyPercent: number;
  headroomV: number | null;
  isOverloaded: boolean;
}

export interface LoadAnalysis {
  componentId: ComponentInstanceId;
  refDes: string;
  name: string;
  category: ComponentCategory;
  nominalCurrentMa: number;
  peakCurrentMa: number;
  supplyVoltageV: number | null;
}

export interface MassBreakdown {
  category: ComponentCategory;
  massGrams: number;
  componentCount: number;
}

export interface AnalysisResult {
  /** Timestamp of this analysis */
  timestamp: number;
  powerSources: PowerSourceAnalysis[];
  regulators: RegulatorAnalysis[];
  loads: LoadAnalysis[];
  totalNominalCurrentMa: number;
  totalPeakCurrentMa: number;
  totalPowerW: number;
  estimatedRuntimeHours: number | null;
  batteryCapacityMah: number;
  batteryReservePercent: number;
  totalMassGrams: number;
  massByCategory: MassBreakdown[];
  componentCount: number;
  netCount: number;
  connectedPinCount: number;
  unconnectedRequiredPinCount: number;
  warningCount: number;
  errorCount: number;
  /** Is the analysis valid (enough power sources present) */
  isValid: boolean;
  notes: string[];
}

// ─── ERC Validation ──────────────────────────────────────────────────────────
export type ValidationSeverity = 'error' | 'warning' | 'info' | 'passed';

export type CheckGroup = 'Circuit' | 'Power' | 'Safety' | 'Fit' | 'Rules';

export type FixAction =
  | { type: 'autowire'; componentId: string }
  | { type: 'add-pullups'; componentId: string }
  | { type: 'set-prop'; componentId: string; key: string; value: string | number | boolean }
  | { type: 'rename'; componentId: string }
  | { type: 'remove'; componentIds: string[] }
  | { type: 'remove-wires'; wireIds: string[] }
  | { type: 'add-part'; definitionId: string }
  | { type: 'insert-switch'; componentId: string }
  | { type: 'rocket'; patch: Partial<RocketConfig> }
  | { type: 'arrange' };

export interface ValidationIssue {
  group: CheckGroup;
  /** One-click repair */
  fix?: { label: string; action: FixAction };
  id: string;
  ruleId: string;
  severity: ValidationSeverity;
  title: string;
  message: string;
  /** Affected component ID (for zoom/highlight) */
  componentId?: ComponentInstanceId;
  /** Affected net ID */
  netId?: NetId;
  /** Affected wire ID */
  wireId?: WireId;
  remediation?: string;
}

// ─── BOM ──────────────────────────────────────────────────────────────────────
export interface BOMEntry {
  definitionId: string;
  refDesignators: string[];
  name: string;
  category: ComponentCategory;
  description: string;
  quantity: number;
  massGrams: number;
  totalMassGrams: number;
  unitCostUsd: number | null;
  totalCostUsd: number | null;
  /** Key value property, e.g. "10kΩ" or "3.3V" */
  value: string;
}

// ─── Netlist ──────────────────────────────────────────────────────────────────
export interface NetlistEntry {
  netId: NetId;
  name: string;
  inferredVoltageV: number | null;
  isPower: boolean;
  isGround: boolean;
  pins: Array<{
    componentId: ComponentInstanceId;
    refDes: string;
    componentName: string;
    pinId: PinId;
    pinLabel: string;
    pinType: PinType;
    protocol?: PinProtocol;
  }>;
}
