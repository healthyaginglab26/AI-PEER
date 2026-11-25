import { Pose } from './types';
import { RepConfig } from './exercises/types';
import { calculateAngle, calculateAngle3D, isConfident } from './exercises/utils';

type RepPhase = 'idle' | 'in_start' | 'in_end';
type Measurement = {primary: number, secondary: number | null};

/** Per-rep angle summary captured each time the rep counter increments.
 *  Field names use "Angle" but for distance-mode reps these are normalized
 *  distance ratios — the consumer should branch on the rep config mode. */
export type RepHistoryEntry = {
  startAngle: number;
  endAngle: number;
  peakAngle: number;
  romDeg: number;
  durationMs: number;
};

const COOLDOWN_MS = 1200;

// must stay in a zone for this many consecutive frames before transitioning
const REQUIRED_FRAMES = 2;

// measurement must travel at least this far between start and end to count
const MIN_MOVEMENT_ANGLE = 15;    // degrees for angle mode
const MIN_MOVEMENT_DISTANCE = 0.05; // ratio for distance mode

export class RepCounter {
  private phase: RepPhase = 'idle';
  private _count = 0;
  private config: RepConfig;
  private lastRepTime = 0;

  // frame persistence
  private framesInZone = 0;
  private lastInZone: 'start' | 'end' | 'none' = 'none';

  // movement tracking
  private startEntryValue: number | null = null;
  private startEntryTime: number | null = null;
  private endPeakValue: number | null = null;

  // per-rep angle history — appended on each successful _count++. consumed by
  // exercise-session / chair-rise-test before stopTracking() resets the counter.
  private _repHistory: RepHistoryEntry[] = [];

  constructor(config: RepConfig) {
    if(config.secondaryConfig && (!(config.secondaryConfig.keypoints ?? config.secondaryKeypoints) || config.mode !== 'angle')) {
      console.warn('RepCounter: secondaryConfig requires secondary keypoints and angle mode');
    }
    this.config = config;
  }

  get count() { return this._count; }
  get targetReps() { return this.config.targetReps; }

  // debug
  private _lastAngle: number | null = null;
  private _debugConfidences: string = '';
  private _debugPositions: string = '';
  get lastAngle() { return this._lastAngle; }
  get currentPhase() { return this.phase; }
  get debugConfidences() { return this._debugConfidences; }
  get debugPositions() { return this._debugPositions; }

  /** Snapshot copy of the per-rep history accumulated since the last reset. */
  getRepHistory(): RepHistoryEntry[] {
    return [...this._repHistory];
  }

  /** Clear rep history without touching count or phase. Used when a caller
   *  has already drained the history into a per-set accumulator and wants a
   *  fresh slate for the next set without resetting the counter itself. */
  clearRepHistory() {
    this._repHistory = [];
  }

  private computeValue(pose: Pose): Measurement | null {
    const { keypoints, secondaryKeypoints: legacySecondaryKeypoints, secondaryConfig, mode } = this.config;
    const secondaryKeypoints = secondaryConfig?.keypoints ?? legacySecondaryKeypoints;
    const [kp1Name, kp2Name, kp3Name] = keypoints;

    const kp1 = pose.keypoints.find(k => k.name === kp1Name);
    const kp2 = pose.keypoints.find(k => k.name === kp2Name);
    const kp3 = pose.keypoints.find(k => k.name === kp3Name);

    if (!kp1 || !kp2 || !kp3) return null;

    this._debugConfidences = `${kp1Name}:${kp1.confidence.toFixed(2)} ${kp2Name}:${kp2.confidence.toFixed(2)} ${kp3Name}:${kp3.confidence.toFixed(2)}`;

    if (!isConfident(kp1) || !isConfident(kp2) || !isConfident(kp3)) return null;

    if (mode === 'distance') {
      // kp1 = moving knee, kp2 = anchor knee, kp3 = reference (hip) for normalization
      const dx = Math.abs(kp1.x - kp2.x);
      const dy = Math.abs(kp1.y - kp2.y);
      const dist = Math.sqrt(dx * dx + dy * dy);
      const torsoHeight = Math.abs(kp3.y - kp2.y);
      const ratio = torsoHeight > 0.01 ? dist / torsoHeight : 0;
      this._debugPositions = `dx:${dx.toFixed(3)} dy:${dy.toFixed(3)} dist:${dist.toFixed(3)} norm:${ratio.toFixed(3)}`;
      return {primary: ratio, secondary: null};
    }

    if (mode === 'angle3d') {
      const angle3d = calculateAngle3D(kp1, kp2, kp3);
      this._debugPositions = `3D ${kp3Name}: (${kp3.x.toFixed(3)}, ${kp3.y.toFixed(3)}, z:${(kp3.z ?? 0).toFixed(3)})`;
      return {primary: angle3d, secondary: null};
    }

    // default: angle mode (2D)
    const angle1 = calculateAngle(kp1, kp2, kp3);

    // bilateral: also require the secondary side's keypoints, average angles only if no secondaryConfig is present. If secondaryConfig is present, treat the two sides independently and don't average.
    if (secondaryKeypoints) {
      const [s1Name, s2Name, s3Name] = secondaryKeypoints;
      const s1 = pose.keypoints.find(k => k.name === s1Name);
      const s2 = pose.keypoints.find(k => k.name === s2Name);
      const s3 = pose.keypoints.find(k => k.name === s3Name);
      if (!s1 || !s2 || !s3) return null;

      this._debugConfidences += ` | ${s1Name}:${s1.confidence.toFixed(2)} ${s2Name}:${s2.confidence.toFixed(2)} ${s3Name}:${s3.confidence.toFixed(2)}`;

      if (!isConfident(s1) || !isConfident(s2) || !isConfident(s3)) return null;

      const angle2 = calculateAngle(s1, s2, s3);

      if(this.config.secondaryConfig) {
        // independent check: don't average
        this._debugPositions = `P:${angle1.toFixed(0)}° S:${angle2.toFixed(0)}°`;
        return { primary: angle1, secondary: angle2 };
      }

      const avg = (angle1 + angle2) / 2;
      this._debugPositions = `L:${angle1.toFixed(0)}° R:${angle2.toFixed(0)}° avg:${avg.toFixed(0)}°`;
      return {primary: avg, secondary: null};
    }

    this._debugPositions = `${kp3Name}: (${kp3.x.toFixed(3)}, ${kp3.y.toFixed(3)})`;
    return {primary: angle1, secondary: null};
  }

  update(pose: Pose): number {
    const { startMin, startMax, endMin, endMax, mode, secondaryConfig } = this.config;
    const minMovement = mode === 'distance' ? MIN_MOVEMENT_DISTANCE : MIN_MOVEMENT_ANGLE;

    const measurement = this.computeValue(pose);
    if (measurement === null) return this._count;

    const { primary: value, secondary } = measurement;

    // secondaryConfig present but no valid secondary measurement: skip the frame
    // (same treatment as low confidence) so it can never count as a pass
    if (secondaryConfig && secondary === null) return this._count;

    this._lastAngle = Math.round(value * (mode === 'distance' ? 1000 : 10)) / (mode === 'distance' ? 1000 : 10);

    const primaryInStart = value >= startMin && value <= startMax;
    const primaryInEnd = value >= endMin && value <= endMax;

    const secondaryInStart = !secondaryConfig ||
      (secondary! >= secondaryConfig.startMin && secondary! <= secondaryConfig.startMax);
    const secondaryInEnd = !secondaryConfig ||
      (secondary! >= secondaryConfig.endMin && secondary! <= secondaryConfig.endMax);

    const inStart = primaryInStart && secondaryInStart;
    const inEnd = primaryInEnd && secondaryInEnd;

    // track consecutive frames in the same zone
    const currentZone: 'start' | 'end' | 'none' = inStart ? 'start' : inEnd ? 'end' : 'none';
    if (currentZone === this.lastInZone && currentZone !== 'none') {
      this.framesInZone++;
    } else {
      this.framesInZone = currentZone !== 'none' ? 1 : 0;
    }
    this.lastInZone = currentZone;

    const confirmedInStart = currentZone === 'start' && this.framesInZone >= REQUIRED_FRAMES;
    const confirmedInEnd = currentZone === 'end' && this.framesInZone >= REQUIRED_FRAMES;

    switch (this.phase) {
      case 'idle':
        if (confirmedInStart) {
          this.phase = 'in_start';
          this.startEntryValue = value;
          this.startEntryTime = Date.now();
          this.endPeakValue = null;
        }
        break;

      case 'in_start':
        if (confirmedInEnd) {
          this.phase = 'in_end';
          this.endPeakValue = value;
        }
        break;

      case 'in_end':
        if (inEnd && this.endPeakValue !== null) {
          if (endMin < startMin) {
            this.endPeakValue = Math.min(this.endPeakValue, value);
          } else {
            this.endPeakValue = Math.max(this.endPeakValue, value);
          }
        }

        if (confirmedInStart && Date.now() - this.lastRepTime >= COOLDOWN_MS) {
          const traveled = this.startEntryValue !== null && this.endPeakValue !== null
            ? Math.abs(this.startEntryValue - this.endPeakValue)
            : 0;

          if (traveled >= minMovement) {
            this._count++;
            this.lastRepTime = Date.now();

            // record this rep's angle history. only push when the rep actually
            // counted — partial movements that don't clear minMovement get the
            // phase reset below but don't pollute the history.
            if (
              this.startEntryValue !== null &&
              this.endPeakValue !== null &&
              this.startEntryTime !== null
            ) {
              const round1 = (n: number) => Math.round(n * 10) / 10;
              this._repHistory.push({
                startAngle: round1(this.startEntryValue),
                endAngle: round1(value),
                peakAngle: round1(this.endPeakValue),
                romDeg: round1(Math.abs(this.endPeakValue - this.startEntryValue)),
                durationMs: Date.now() - this.startEntryTime,
              });
            }
          }
          this.phase = 'in_start';
          this.startEntryValue = value;
          this.startEntryTime = Date.now();
          this.endPeakValue = null;
        }
        break;
    }

    return this._count;
  }

  reset() {
    this._count = 0;
    this.phase = 'idle';
    this.lastRepTime = 0;
    this.framesInZone = 0;
    this.lastInZone = 'none';
    this.startEntryValue = null;
    this.startEntryTime = null;
    this.endPeakValue = null;
    this._repHistory = [];
  }
}
