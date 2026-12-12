import React from "react";
import {
    SimulariumController,
    ColormapName,
    ColormapSpec,
    FeatureSpec,
    RgbCompositeSpec,
} from "@aics/simularium-viewer";

/**
 * The example app's sidebar is 260px wide, so the controls stack full width
 * instead of sitting in columns; a row of fixed-width columns overflows it and
 * pushes the later controls out of view.
 */
const labelStyle: React.CSSProperties = {
    display: "block",
    fontSize: "10px",
    opacity: 0.6,
    marginTop: "3px",
};
const selectStyle: React.CSSProperties = {
    display: "block",
    width: "100%",
    boxSizing: "border-box",
    fontSize: "12px",
};

/** Turned on when a feature is picked on a row that was still solid. */
const DEFAULT_COLORMAP: ColormapName = "viridis";

/** The colormap select's value for James Sharp's three-feature mode. */
const RGB_MODE = "rgb";
type RowMode = ColormapName | typeof RGB_MODE | null;
type RgbKeys = [string, string, string];
const CHANNELS: Array<{ label: string; color: string }> = [
    { label: "red", color: "#f44" },
    { label: "green", color: "#4f4" },
    { label: "blue", color: "#48f" },
];

/** Three distinct feature keys to start an RGB row on, cycling if there are fewer. */
function defaultRgbKeys(features: FeatureSpec[]): RgbKeys {
    const keys = features.map((f) => f.key);
    return [0, 1, 2].map((i) => keys[i % keys.length] ?? "") as RgbKeys;
}

const BUILT_IN_COLORMAPS: ColormapName[] = [
    "viridis",
    "plasma",
    "magma",
    "inferno",
    "turbo",
    "gray",
];

// Approximate per-colormap stops (each [r,g,b] in [0,1]) used only for the
// preview swatch in this demo UI. The viewer itself uses its own LUT.
const PREVIEW_STOPS: Record<ColormapName, Array<[number, number, number]>> = {
    viridis: [
        [0.267, 0.005, 0.329],
        [0.282, 0.14, 0.458],
        [0.254, 0.265, 0.53],
        [0.207, 0.372, 0.553],
        [0.164, 0.471, 0.558],
        [0.128, 0.567, 0.551],
        [0.135, 0.659, 0.518],
        [0.267, 0.749, 0.441],
        [0.478, 0.821, 0.318],
        [0.741, 0.873, 0.15],
        [0.993, 0.906, 0.144],
    ],
    plasma: [
        [0.05, 0.03, 0.528],
        [0.294, 0.014, 0.631],
        [0.471, 0.018, 0.659],
        [0.624, 0.097, 0.622],
        [0.751, 0.196, 0.534],
        [0.855, 0.305, 0.428],
        [0.937, 0.42, 0.327],
        [0.989, 0.547, 0.236],
        [0.993, 0.692, 0.166],
        [0.949, 0.841, 0.184],
        [0.94, 0.975, 0.131],
    ],
    magma: [
        [0.001, 0.0, 0.014],
        [0.071, 0.057, 0.207],
        [0.197, 0.066, 0.396],
        [0.346, 0.078, 0.47],
        [0.484, 0.117, 0.5],
        [0.633, 0.156, 0.494],
        [0.788, 0.196, 0.439],
        [0.916, 0.293, 0.357],
        [0.985, 0.477, 0.348],
        [0.997, 0.677, 0.443],
        [0.987, 0.991, 0.749],
    ],
    inferno: [
        [0.001, 0.0, 0.014],
        [0.116, 0.045, 0.255],
        [0.282, 0.062, 0.421],
        [0.45, 0.118, 0.422],
        [0.612, 0.176, 0.378],
        [0.768, 0.245, 0.301],
        [0.89, 0.35, 0.198],
        [0.971, 0.491, 0.083],
        [0.988, 0.652, 0.213],
        [0.954, 0.831, 0.379],
        [0.988, 0.998, 0.645],
    ],
    turbo: [
        [0.19, 0.072, 0.231],
        [0.275, 0.408, 0.851],
        [0.166, 0.703, 0.916],
        [0.247, 0.913, 0.633],
        [0.621, 0.991, 0.349],
        [0.927, 0.959, 0.29],
        [0.999, 0.815, 0.211],
        [0.978, 0.561, 0.146],
        [0.886, 0.3, 0.075],
        [0.706, 0.083, 0.007],
        [0.48, 0.016, 0.011],
    ],
    gray: [
        [0, 0, 0],
        [1, 1, 1],
    ],
};

function gradientCss(name: ColormapName): string {
    const stops = PREVIEW_STOPS[name];
    const parts = stops.map((c, i) => {
        const pct = (i / (stops.length - 1)) * 100;
        const r = Math.round(c[0] * 255);
        const g = Math.round(c[1] * 255);
        const b = Math.round(c[2] * 255);
        return `rgb(${r},${g},${b}) ${pct.toFixed(1)}%`;
    });
    return `linear-gradient(to right, ${parts.join(", ")})`;
}

export interface ColormapTypeBinding {
    /** agent type id in the trajectory's type mapping */
    typeId: number;
    /** human-readable label, e.g. type name */
    label: string;
    /** the features this type declares, to populate the feature picker */
    features: FeatureSpec[];
    /** which of them to start on */
    initialFeatureKey: string;
    /** color for agents whose value is NaN; omit for the type's solid color */
    nanColor?: string;
    /** initial colormap, "rgb" for the composite, or null = solid */
    initialColormap: RowMode;
    /** the features on red, green and blue when the row starts in RGB mode */
    initialRgbKeys?: RgbKeys;
}

/** What a row is currently showing. */
interface RowSelection {
    colormap: RowMode;
    featureKey: string;
    /** the three channel features; kept while the row is in another mode */
    rgbKeys: RgbKeys;
}

interface Props {
    controller: SimulariumController;
    bindings: ColormapTypeBinding[];
}

interface State {
    selection: Map<number, RowSelection>;
}

class ColormapControls extends React.Component<Props, State> {
    constructor(props: Props) {
        super(props);
        const selection = new Map<number, RowSelection>();
        for (const b of props.bindings) {
            selection.set(b.typeId, {
                colormap: b.initialColormap,
                featureKey: b.initialFeatureKey,
                rgbKeys: b.initialRgbKeys ?? defaultRgbKeys(b.features),
            });
        }
        this.state = { selection };
    }

    /**
     * Push the row's current (colormap, feature) pair to the controller. The
     * range is deliberately left off the spec so it comes from the selected
     * feature's own min/max -- which is what makes switching features work.
     */
    private apply = (
        binding: ColormapTypeBinding,
        next: RowSelection
    ): void => {
        const { controller } = this.props;
        if (next.colormap === null) {
            controller.clearColormapForType(binding.typeId);
        } else if (next.colormap === RGB_MODE) {
            // Ranges come from each feature's own min/max, as for a colormap.
            const [red, green, blue] = next.rgbKeys;
            const spec: RgbCompositeSpec = {
                mode: "rgb",
                red: { featureKey: red },
                green: { featureKey: green },
                blue: { featureKey: blue },
            };
            controller.setColormapForType(binding.typeId, spec);
        } else {
            const spec: ColormapSpec = {
                name: next.colormap,
                featureKey: next.featureKey,
                nanColor: binding.nanColor,
            };
            controller.setColormapForType(binding.typeId, spec);
        }
        const selection = new Map(this.state.selection);
        selection.set(binding.typeId, next);
        this.setState({ selection });
    };

    private current(binding: ColormapTypeBinding): RowSelection {
        return (
            this.state.selection.get(binding.typeId) ?? {
                colormap: binding.initialColormap,
                featureKey: binding.initialFeatureKey,
                rgbKeys:
                    binding.initialRgbKeys ?? defaultRgbKeys(binding.features),
            }
        );
    }

    private handleColormapChange = (
        binding: ColormapTypeBinding,
        value: string
    ): void => {
        this.apply(binding, {
            ...this.current(binding),
            colormap:
                value === "__solid__"
                    ? null
                    : value === RGB_MODE
                      ? RGB_MODE
                      : (value as ColormapName),
        });
    };

    private handleRgbKeyChange = (
        binding: ColormapTypeBinding,
        channel: number,
        featureKey: string
    ): void => {
        const current = this.current(binding);
        const rgbKeys = [...current.rgbKeys] as RgbKeys;
        rgbKeys[channel] = featureKey;
        this.apply(binding, { ...current, colormap: RGB_MODE, rgbKeys });
    };

    private handleFeatureChange = (
        binding: ColormapTypeBinding,
        featureKey: string
    ): void => {
        const current = this.current(binding);
        this.apply(binding, {
            ...current,
            featureKey,
            // Choosing a feature on a row that is still Solid would otherwise
            // do nothing visible, which reads as a broken control.
            colormap: current.colormap ?? DEFAULT_COLORMAP,
        });
    };

    public render(): React.ReactNode {
        const { bindings } = this.props;
        if (bindings.length === 0) return null;
        return (
            <div
                style={{
                    border: "1px solid #ccc",
                    padding: "8px",
                    margin: "4px 0",
                    background: "#222",
                    color: "#eee",
                }}
            >
                <div style={{ fontWeight: "bold", marginBottom: "6px" }}>
                    Colormaps
                </div>
                {bindings.map((b) => {
                    const { colormap, featureKey, rgbKeys } = this.current(b);
                    const feature = b.features.find(
                        (f) => f.key === featureKey
                    );
                    const nameOf = (key: string) =>
                        b.features.find((f) => f.key === key)?.name ?? key;
                    const isRgb = colormap === RGB_MODE;
                    return (
                        <div
                            key={b.typeId}
                            style={{
                                marginBottom: "10px",
                                fontSize: "12px",
                            }}
                        >
                            <div
                                style={{
                                    display: "flex",
                                    justifyContent: "space-between",
                                    gap: "6px",
                                }}
                            >
                                <span>{b.label}</span>
                                <span
                                    style={{ opacity: 0.7, fontSize: "11px" }}
                                >
                                    {isRgb
                                        ? "each channel on its own range, NaN = 0"
                                        : `${feature?.min}–${feature?.max}` +
                                          (feature?.unit
                                              ? ` ${feature.unit}`
                                              : "") +
                                          (b.nanColor
                                              ? ", NaN magenta"
                                              : ", NaN solid")}
                                </span>
                            </div>
                            {isRgb ? (
                                CHANNELS.map((channel, i) => (
                                    <label
                                        key={channel.label}
                                        style={labelStyle}
                                    >
                                        <span style={{ color: channel.color }}>
                                            {channel.label}
                                        </span>{" "}
                                        from feature
                                        <select
                                            value={rgbKeys[i]}
                                            onChange={(e) =>
                                                this.handleRgbKeyChange(
                                                    b,
                                                    i,
                                                    e.target.value
                                                )
                                            }
                                            style={selectStyle}
                                        >
                                            {b.features.map((f) => (
                                                <option
                                                    key={f.key}
                                                    value={f.key}
                                                >
                                                    {f.name ?? f.key}
                                                </option>
                                            ))}
                                        </select>
                                    </label>
                                ))
                            ) : (
                                <label style={labelStyle}>
                                    colour by feature
                                    <select
                                        value={featureKey}
                                        onChange={(e) =>
                                            this.handleFeatureChange(
                                                b,
                                                e.target.value
                                            )
                                        }
                                        style={selectStyle}
                                    >
                                        {b.features.map((f) => (
                                            <option key={f.key} value={f.key}>
                                                {f.name ?? f.key}
                                            </option>
                                        ))}
                                    </select>
                                </label>
                            )}
                            <label style={labelStyle}>
                                colormap
                                <select
                                    value={colormap ?? "__solid__"}
                                    onChange={(e) =>
                                        this.handleColormapChange(
                                            b,
                                            e.target.value
                                        )
                                    }
                                    style={selectStyle}
                                >
                                    <option value="__solid__">Solid</option>
                                    <option value={RGB_MODE}>
                                        RGB composite (3 features)
                                    </option>
                                    {BUILT_IN_COLORMAPS.map((name) => (
                                        <option key={name} value={name}>
                                            {name}
                                        </option>
                                    ))}
                                </select>
                            </label>
                            {isRgb ? (
                                // One bar per channel: black at the channel's min, full
                                // colour at its max. No single bar can show the mix.
                                <div
                                    title={rgbKeys.map(nameOf).join(" / ")}
                                    style={{ marginTop: "3px" }}
                                >
                                    {CHANNELS.map((channel, i) => (
                                        <div
                                            key={channel.label}
                                            style={{
                                                height: "4px",
                                                marginBottom: "1px",
                                                border: "1px solid #444",
                                                borderRadius: "2px",
                                                background: `linear-gradient(to right, #000, ${channel.color})`,
                                            }}
                                        />
                                    ))}
                                </div>
                            ) : (
                                <div
                                    title={colormap ?? "solid color"}
                                    style={{
                                        height: "14px",
                                        marginTop: "3px",
                                        border: "1px solid #444",
                                        borderRadius: "3px",
                                        background: colormap
                                            ? gradientCss(colormap)
                                            : "repeating-linear-gradient(45deg,#555,#555 4px,#666 4px,#666 8px)",
                                    }}
                                />
                            )}
                        </div>
                    );
                })}
            </div>
        );
    }
}

export default ColormapControls;
