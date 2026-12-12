import {
    IClientSimulatorImpl,
    ClientMessageEnum,
    EncodedTypeMapping,
    FeatureColorSpec,
    FeatureSpec,
    TrajectoryFileInfo,
    VisDataMessage,
    VisTypes,
    DEFAULT_CAMERA_SPEC,
} from "@aics/simularium-viewer";

/**
 * The features every agent in this demo carries, in record order. Most are
 * geometric so that a colormap over them has an obvious shape on screen and a
 * wrong mapping is easy to spot: a radial gradient from the centre, a linear
 * ramp along an axis, and an azimuth that wraps all the way around, which
 * shows where the ends of a cyclic-looking ramp actually meet. "wave" is the
 * one that is not a property of where an agent sits: a band sweeping across
 * the box along X, so an agent reads as on while the front passes over it and
 * off otherwise, the way a signal or a state change would.
 *
 * Exported so the example UI builds its pickers from the same list the
 * simulator writes, rather than a copy that can drift.
 */
export const POINT_FEATURE_SPECS: FeatureSpec[] = [
    {
        key: "distance",
        name: "Distance from centre",
        unit: "um",
        min: 0,
        max: 8,
    },
    { key: "x", name: "Position X", unit: "um", min: -6, max: 6 },
    { key: "height", name: "Height (Y)", unit: "um", min: -6, max: 6 },
    { key: "angle", name: "Azimuth around Y", unit: "deg", min: 0, max: 360 },
    { key: "oscillation", name: "Oscillation", min: 0, max: 1 },
    { key: "wave", name: "Wave front", min: 0, max: 1 },
];

/**
 * The colormap each agent type ships with, declared on the type mapping so the
 * load path registers all of them (and therefore several atlas rows) rather
 * than only the first. Type i gets entry i.
 *
 * Deliberately a different feature and ramp per type, so several shapes are
 * on screen at once, including the moving wave on type 1 and an RGB
 * composite on type 2. Ranges are left off so they come from the
 * FeatureSpec above. Only the last declares a nanColor, so its "not
 * applicable" agents go magenta while the others fall back to solid.
 *
 * Exported so the example UI starts in the state the trajectory actually
 * declares instead of a copy that can disagree with it.
 */
export const POINT_TYPE_COLORMAPS: FeatureColorSpec[] = [
    { name: "viridis", featureKey: "distance" },
    { name: "inferno", featureKey: "wave" },
    // James Sharp's mode: three features straight into R, G and B. Red
    // brightens with distance from the centre, green flashes as the wave
    // passes, blue pulses with the oscillation (and is 0 on the NaN agents).
    {
        mode: "rgb",
        red: { featureKey: "distance" },
        green: { featureKey: "wave" },
        blue: { featureKey: "oscillation" },
    },
    { name: "turbo", featureKey: "angle", nanColor: "#ff00ff" },
];

/**
 * A small demo simulator that emits the per-agent features above so colormaps
 * can be tested. Every 7th agent carries NaN for "oscillation" so the "not
 * applicable" path is visible; the geometric features are always defined.
 */
export default class PointFeatureSimulator implements IClientSimulatorImpl {
    nPoints: number;
    pointsData: number[];
    /** per-agent phase offset for the oscillating feature, in radians */
    phase: number[];
    currentFrame: number;
    nTypes: number;

    constructor(nPoints: number, nTypes: number) {
        this.nPoints = nPoints;
        this.nTypes = nTypes;
        this.pointsData = [];
        this.phase = [];
        for (let i = 0; i < nPoints; ++i) {
            this.pointsData.push(this.rand(-4, 4));
            this.pointsData.push(this.rand(-4, 4));
            this.pointsData.push(this.rand(-4, 4));
            this.phase.push(Math.random() * Math.PI * 2);
        }
        this.currentFrame = 0;
    }

    private rand(min: number, max: number): number {
        return Math.random() * (max - min) + min;
    }

    public update(_dt: number): VisDataMessage {
        const amplitude = 0.05;
        for (let ii = 0; ii < this.nPoints; ++ii) {
            this.pointsData[ii * 3 + 0] += this.rand(-amplitude, amplitude);
            this.pointsData[ii * 3 + 1] += this.rand(-amplitude, amplitude);
            this.pointsData[ii * 3 + 2] += this.rand(-amplitude, amplitude);
        }
        // Smoothly varying oscillation feature in [0,1]. Period ~250 frames.
        const t = (this.currentFrame * (Math.PI * 2)) / 250;
        // A wave front sweeping along X across the whole box every 120 frames.
        // The band is 1 um wide with a steep edge (quartic falloff), so the
        // feature is ~1 inside it and 0 outside: an on/off signal that moves.
        const waveFront = -6 + ((this.currentFrame % 120) / 120) * 12;
        const waveHalfWidth = 1.0;
        const agentData: number[] = [];
        for (let ii = 0; ii < this.nPoints; ++ii) {
            const x = this.pointsData[ii * 3 + 0];
            const y = this.pointsData[ii * 3 + 1];
            const z = this.pointsData[ii * 3 + 2];
            const distance = Math.sqrt(x * x + y * y + z * z);
            // atan2 gives (-PI, PI]; shift to [0, 360) so the wrap is at +X
            const angle = ((Math.atan2(z, x) * 180) / Math.PI + 360) % 360;
            // Every 7th agent has no oscillation value. NaN is how "not
            // applicable" is carried, and it is what exercises the nanColor /
            // solid-color fallback; without it nothing in this demo is ever
            // non-finite.
            const oscillation =
                ii % 7 === 0 ? NaN : 0.5 + 0.5 * Math.sin(t + this.phase[ii]);
            const wave = Math.max(
                0,
                1 - Math.pow((x - waveFront) / waveHalfWidth, 4)
            );

            agentData.push(VisTypes.ID_VIS_TYPE_DEFAULT); // vis type
            agentData.push(ii); // instance id
            agentData.push(ii % this.nTypes); // type
            agentData.push(x);
            agentData.push(y);
            agentData.push(z);
            agentData.push(0); // rx
            agentData.push(0); // ry
            agentData.push(0); // rz
            agentData.push(0.5); // collision radius
            agentData.push(0); // nSubpoints
            // features, in POINT_FEATURE_SPECS order
            agentData.push(POINT_FEATURE_SPECS.length);
            agentData.push(distance);
            agentData.push(x);
            agentData.push(y);
            agentData.push(angle);
            agentData.push(oscillation);
            agentData.push(wave);
        }
        const frameData: VisDataMessage = {
            msgType: ClientMessageEnum.ID_VIS_DATA_ARRIVE,
            bundleStart: this.currentFrame,
            bundleSize: 1,
            bundleData: [
                {
                    data: agentData,
                    frameNumber: this.currentFrame,
                    time: this.currentFrame,
                },
            ],
            fileName: "point-feature-demo",
        };
        this.currentFrame++;
        return frameData;
    }

    public getInfo(): TrajectoryFileInfo {
        const typeMapping: EncodedTypeMapping = {};
        for (let i = 0; i < this.nTypes; ++i) {
            const entry: EncodedTypeMapping[number] = {
                name: `point${i}`,
                geometry: {
                    url: "",
                    color: "",
                    displayType: undefined as unknown as never,
                    features: POINT_FEATURE_SPECS,
                },
            };
            const colormap = POINT_TYPE_COLORMAPS[i];
            if (colormap) {
                // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
                entry.geometry!.colormap = colormap;
            }
            typeMapping[i] = entry;
        }
        return {
            connId: "point-feature-demo",
            msgType: ClientMessageEnum.ID_TRAJECTORY_FILE_INFO,
            version: 4,
            timeStepSize: 1,
            totalSteps: 1000,
            size: { x: 12, y: 12, z: 12 },
            cameraDefault: DEFAULT_CAMERA_SPEC,
            typeMapping: typeMapping,
            spatialUnits: { magnitude: 1, name: "m" },
            timeUnits: { magnitude: 1, name: "s" },
        };
    }

    public updateSimulationState(_data: Record<string, unknown>): void {
        // no-op
    }
}
