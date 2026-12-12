import { map, round, isEqual } from "lodash";
import jsLogger from "js-logger";
import { Color } from "three";
import { AgentColorInfo } from "./types.js";
import {
    ColormapSpec,
    FeatureColorSpec,
    FeatureSpec,
    RgbCompositeSpec,
} from "../simularium/types.js";
import {
    COLORMAP_LUT_FLOATS,
    COLORMAP_NAN_INDEX,
    COLORMAP_ROW_ENTRIES,
    buildColormapLut,
    isRgbCompositeSpec,
    RgbChannelState,
} from "./Colormaps.js";

// Shares the level VisGeometry sets on this named logger.
const logger = jsLogger.get("visgeometry");

/**
 * Range used when neither the colormap nor the feature declares one.
 * Auto-ranging from the data arrives with V5.
 */
const DEFAULT_FEATURE_RANGE: [number, number] = [0, 1];

export interface ColorArrayAndCount {
    colorArray: Float32Array<ArrayBuffer>;
    numberOfColors: number;
}

export function convertColorStringToNumber(color: number | string): number {
    if (typeof color !== "string") {
        return color;
    }
    return parseInt(color.toString().replace(/^#/, "0x"), 16);
}

export function convertColorNumberToString(color: number | string): string {
    if (typeof color === "string") {
        return color;
    }
    return "#" + new Color(color).getHexString();
}

/**
 * Per-type colormap state. When a type has an entry here, it is rendered via
 * colormap lookup instead of its solid color. `lutRow` indexes the row in
 * the LUT atlas where this colormap's 256-entry RGBA palette lives.
 */
export interface ColormapTypeState {
    spec: ColormapSpec;
    lutRow: number;
    /** `spec.featureKey` resolved against the type's FeatureSpec list */
    featureIndex: number;
    min: number;
    max: number;
    /** resolved from `spec.nanColor`; null means render NaN as solid */
    nanColor: Color | null;
}

/**
 * Per-type RGB composite state: the three channel specs resolved against the
 * type's FeatureSpec list. Types in this map render by packing three features
 * into one color per instance; they hold no LUT row.
 */
export interface RgbCompositeTypeState {
    spec: RgbCompositeSpec;
    channels: [RgbChannelState, RgbChannelState, RgbChannelState];
}

/**
 * A Color holding the hex values as written, which is how the palette and
 * the colormap stops are stored and how the composite pass writes them out.
 * `new Color(string)` converts to linear instead, and the color would render
 * darker than asked.
 */
const rawColor = (hex: string): Color => {
    const value = convertColorStringToNumber(hex);
    return new Color().setRGB(
        ((value >> 16) & 0xff) / 255,
        ((value >> 8) & 0xff) / 255,
        (value & 0xff) / 255
    );
};

class ColorHandler {
    public agentTypeToColorId: Map<number, number>;
    /** agentType -> RGB composite state. A type is in at most one of the two maps. */
    private agentTypeToRgbComposite: Map<number, RgbCompositeTypeState>;
    private colorsData: Float32Array<ArrayBuffer>;
    /** agent types already reported as unmapped, so we warn once each */
    private warnedUnknownTypes: Set<number>;
    /**
     * agentType -> colormap state, when the type is colormapped.
     * Types not in this map render via the solid-color path.
     */
    private agentTypeToColormap: Map<number, ColormapTypeState>;
    /**
     * agentType -> the features its agents carry, in record order. Declared on
     * the type mapping; needed to resolve a colormap's featureKey to the index
     * into `agentData.features`.
     */
    private agentTypeToFeatures: Map<number, FeatureSpec[]>;
    /**
     * 2D LUT atlas (rows of 256 RGBA entries) packed into a Float32Array.
     * Length = lutAtlasRows * COLORMAP_LUT_FLOATS.
     */
    private lutAtlas: Float32Array;
    private lutAtlasRows: number;
    /**
     * Rows released by clearColormapForType, reused before the atlas grows.
     * Without this, a clear/set cycle on the same type adds a row every time.
     */
    private freeLutRows: number[];

    constructor() {
        this.agentTypeToColorId = new Map<number, number>();
        // will be set by makeColorDataArray, but need to initialize
        // so that typescript doesn't complain
        this.colorsData = new Float32Array(0);
        this.agentTypeToColormap = new Map<number, ColormapTypeState>();
        this.agentTypeToRgbComposite = new Map<number, RgbCompositeTypeState>();
        this.agentTypeToFeatures = new Map<number, FeatureSpec[]>();
        this.lutAtlas = new Float32Array(0);
        this.lutAtlasRows = 0;
        this.freeLutRows = [];
        this.warnedUnknownTypes = new Set<number>();
    }

    private get numberOfColors(): number {
        return this.colorsData.length / 4;
    }

    private makeColorDataArray(
        colors: (number | string)[]
    ): Float32Array<ArrayBuffer> {
        const colorNumbers = colors.map(convertColorStringToNumber);
        const numberOfColors = colors.length;
        // fill buffer of colors:
        const colorsData = new Float32Array(numberOfColors * 4);
        for (let i = 0; i < numberOfColors; i += 1) {
            // each color is currently a hex value:
            colorsData[i * 4 + 0] =
                ((colorNumbers[i] & 0x00ff0000) >> 16) / 255.0;
            colorsData[i * 4 + 1] =
                ((colorNumbers[i] & 0x0000ff00) >> 8) / 255.0;
            colorsData[i * 4 + 2] =
                ((colorNumbers[i] & 0x000000ff) >> 0) / 255.0;
            colorsData[i * 4 + 3] = 1.0;
        }
        return colorsData;
    }

    private convertDataColorIndexToId(dataColorIndex: number): number {
        if (dataColorIndex % 4 !== 0) {
            return -1;
        }
        const index = dataColorIndex / 4;
        // this loops the index back to the beginning of the array
        // in the chance that the index is out of range, which
        // should be impossible. But just being cautious
        return index % this.numberOfColors;
    }

    /**
     * returns the index into the colorsData array
     */
    private getColorDataIndex(color: number[]): number {
        const colorArray = this.colorsData;
        const colorToCheck = map(color, (num) => round(num, 6));
        for (let i = 0; i < colorArray.length - 3; i += 4) {
            const index = i;
            const currentColor = [
                round(this.colorsData[i], 6),
                round(this.colorsData[i + 1], 6),
                round(this.colorsData[i + 2], 6),
                this.colorsData[i + 3],
            ];
            if (isEqual(currentColor, colorToCheck)) {
                return index;
            }
        }
        return -1;
    }

    /**
     * returns the index in terms of numberOfColors (colorId). No conversion
     * is necessary because agentTypeToColorId is also using this index
     */
    private getColorIdForAgentType(typeId: number): number {
        const index = this.agentTypeToColorId.get(typeId);
        if (index === undefined) {
            // Not an error the user can act on, but it means this type will
            // render in the fallback color rather than an assigned one, so
            // say so once instead of silently.
            if (!this.warnedUnknownTypes.has(typeId)) {
                this.warnedUnknownTypes.add(typeId);
                logger.warn(
                    `No color assigned to agent type ${typeId}; using the first color in the palette.`
                );
            }
            return -1;
        }
        return index;
    }

    /**
     * @param agentType agent type number
     * @param colorId index into the numberOfColors
     */
    private setColorForAgentType(agentType: number, colorId: number): void {
        this.agentTypeToColorId.set(agentType, colorId);
    }

    private getColorById(colorId: number): Color {
        if (colorId >= this.numberOfColors) {
            // Wrapping this by modulo returned a real but wrong color and hid
            // the mismatch. Fall back to the first color and say so.
            logger.warn(
                `Color id ${colorId} is out of range for a palette of ${this.numberOfColors}; using the first color.`
            );
            colorId = 0;
        }
        if (colorId < 0) {
            colorId = 0;
        }

        return new Color(
            this.colorsData[colorId * 4],
            this.colorsData[colorId * 4 + 1],
            this.colorsData[colorId * 4 + 2]
        );
    }

    private addNewColor(color: number | string): number {
        const colorNumber = convertColorStringToNumber(color);
        const newColor = [
            ((colorNumber & 0x00ff0000) >> 16) / 255.0,
            ((colorNumber & 0x0000ff00) >> 8) / 255.0,
            ((colorNumber & 0x000000ff) >> 0) / 255.0,
            1.0,
        ];
        const colorDataIndex = this.getColorDataIndex(newColor);
        if (colorDataIndex !== -1) {
            // found the color, need to return the colorId to the
            // external caller, with no other changes needed
            return this.convertDataColorIndexToId(colorDataIndex);
        }
        // the color isn't in colorsData, so add it and return the colorId
        const newColorDataIndex = this.colorsData.length;
        const newArray = [...this.colorsData, ...newColor];
        const newColorData = new Float32Array(newArray.length);
        newColorData.set(newArray);
        this.colorsData = newColorData;
        return this.convertDataColorIndexToId(newColorDataIndex);
    }

    /**
     * Check if the new color is in our current array of color options, if not,
     * add it before returning the index
     */
    private getColorId(color: string): number {
        return this.addNewColor(color);
    }

    /**
     * Called after the palette has been replaced. An agent type still mapped to
     * a color id past the end of the new palette would otherwise be looked up
     * by modulo and render a real but wrong color, so the whole mapping is
     * dropped; the caller is expected to re-run its initial color assignment
     * against the new palette.
     */
    private dropColorIdsPastPalette(): void {
        const stale = [...this.agentTypeToColorId.entries()].filter(
            ([, colorId]) => colorId >= this.numberOfColors
        );
        if (stale.length === 0) {
            return;
        }
        logger.warn(
            `Agent types [${stale
                .map(([typeId]) => typeId)
                .join(", ")}] were mapped past the end of the new ` +
                `${this.numberOfColors}-color palette. Clearing the color mapping; ` +
                `colors must be assigned again.`
        );
        this.clearColorMapping();
    }

    public updateColorArray(colors: (number | string)[]): ColorArrayAndCount {
        this.colorsData = this.makeColorDataArray(colors);
        this.dropColorIdsPastPalette();
        return {
            colorArray: this.colorsData,
            numberOfColors: this.numberOfColors,
        };
    }

    public clearColorMapping(): void {
        this.agentTypeToColorId.clear();
        this.warnedUnknownTypes.clear();
    }

    public setColorForAgentTypes(
        agentTypes: number[],
        color: string | number
    ): ColorArrayAndCount {
        const colorString = convertColorNumberToString(color);
        const colorId = this.getColorId(colorString);
        /**
         * Sets one color for a set of ids, using an index into a color array
         * @param ids agent ids that should all have the same color
         * @param colorId index into the numberOfColors
         */
        agentTypes.forEach((id) => {
            this.setColorForAgentType(id, colorId);
            this.warnedUnknownTypes.delete(id);
        });
        return {
            colorArray: this.colorsData,
            numberOfColors: this.numberOfColors,
        };
    }

    public getColorInfoForAgentType(agentType: number): AgentColorInfo {
        const colorId = this.getColorIdForAgentType(agentType);
        const color = this.getColorById(colorId);
        return { color, colorId };
    }

    public resetDefaultColorsData(defaultColors: (number | string)[]): void {
        this.clearColorMapping();
        this.updateColorArray(defaultColors);
    }

    /**
     * Declare the features agents of this type carry, in record order. Read
     * from the type mapping, and what `setColormapForType` resolves a
     * `featureKey` against.
     */
    public setFeaturesForType(
        agentType: number,
        features: FeatureSpec[]
    ): void {
        this.agentTypeToFeatures.set(agentType, features);
    }

    /** The features declared for a type, or an empty list if it declared none. */
    public getFeaturesForType(agentType: number): FeatureSpec[] {
        return this.agentTypeToFeatures.get(agentType) ?? [];
    }

    /**
     * Index into `agentData.features` for a feature key on this type, or -1 if
     * the type does not declare that key.
     */
    public resolveFeatureIndex(agentType: number, featureKey: string): number {
        return this.getFeaturesForType(agentType).findIndex(
            (feature) => feature.key === featureKey
        );
    }

    /**
     * Resolve the display range for a colormap: the spec's own bounds first,
     * then the feature's suggested bounds, then a default. Auto-ranging from
     * the data arrives with V5.
     */
    private resolveRange(
        agentType: number,
        featureIndex: number,
        featureKey: string,
        specMin?: number,
        specMax?: number
    ): [number, number] {
        const feature = this.getFeaturesForType(agentType)[featureIndex];
        const min = specMin ?? feature?.min;
        const max = specMax ?? feature?.max;
        if (min === undefined || max === undefined) {
            logger.warn(
                `Colormap for agent type ${agentType} on feature "${featureKey}" ` +
                    `has no min/max, and the feature declares none. Using ` +
                    `[${DEFAULT_FEATURE_RANGE[0]}, ${DEFAULT_FEATURE_RANGE[1]}].`
            );
            return DEFAULT_FEATURE_RANGE;
        }
        return [min, max];
    }

    /**
     * Register or replace a colormap for an agent type. When a type has a
     * colormap, instances of that type render via colormap lookup using the
     * feature named by `spec.featureKey`, normalized into the resolved range.
     *
     * Returns the row in the LUT atlas where this colormap was placed, plus
     * the current atlas contents so the caller can rebuild the GPU texture.
     * Returns null, having warned and changed nothing, when the type does not
     * declare `spec.featureKey`.
     */
    public setColormapForType(
        agentType: number,
        spec: FeatureColorSpec
    ): {
        lutAtlas: Float32Array;
        lutAtlasRows: number;
        /** -1 for an RGB composite, which holds no row */
        lutRow: number;
    } | null {
        if (isRgbCompositeSpec(spec)) {
            return this.setRgbCompositeForType(agentType, spec);
        }
        const featureIndex = this.resolveFeatureIndex(
            agentType,
            spec.featureKey
        );
        if (featureIndex === -1) {
            const declared = this.getFeaturesForType(agentType)
                .map((feature) => feature.key)
                .join(", ");
            logger.warn(
                `Agent type ${agentType} does not declare a feature ` +
                    `"${spec.featureKey}", so no colormap was registered for it. ` +
                    `It declares: [${declared}].`
            );
            return null;
        }
        const [min, max] = this.resolveRange(
            agentType,
            featureIndex,
            spec.featureKey,
            spec.min,
            spec.max
        );
        const nanColor = spec.nanColor ? rawColor(spec.nanColor) : null;
        const lut = buildColormapLut(spec);
        if (nanColor) {
            // Every row reserves its first entry for "not applicable"; the
            // ramp starts after it. getInstanceFeature sends a negative
            // feature value for NaN and the shader reads this entry for it.
            const at = COLORMAP_NAN_INDEX * 4;
            lut[at + 0] = nanColor.r;
            lut[at + 1] = nanColor.g;
            lut[at + 2] = nanColor.b;
            lut[at + 3] = 1.0;
        }
        this.agentTypeToRgbComposite.delete(agentType);
        const existing = this.agentTypeToColormap.get(agentType);
        const reusableRow = existing ? existing.lutRow : this.freeLutRows.pop();
        let lutRow: number;
        if (reusableRow !== undefined) {
            lutRow = reusableRow;
            this.lutAtlas.set(lut, lutRow * COLORMAP_LUT_FLOATS);
        } else {
            lutRow = this.lutAtlasRows;
            const newRows = this.lutAtlasRows + 1;
            const newAtlas = new Float32Array(newRows * COLORMAP_LUT_FLOATS);
            newAtlas.set(this.lutAtlas, 0);
            newAtlas.set(lut, lutRow * COLORMAP_LUT_FLOATS);
            this.lutAtlas = newAtlas;
            this.lutAtlasRows = newRows;
        }
        this.agentTypeToColormap.set(agentType, {
            spec,
            lutRow,
            featureIndex,
            min,
            max,
            nanColor,
        });
        return {
            lutAtlas: this.lutAtlas,
            lutAtlasRows: this.lutAtlasRows,
            lutRow,
        };
    }

    /**
     * Remove a type's colormap, reverting it to solid-color rendering.
     *
     * Rows are allocated one per type, so the row this type held is released
     * for the next type that needs one; otherwise a clear/set cycle grows the
     * atlas without bound. When the last colormap goes away the atlas is
     * dropped entirely, which lets the composite pass skip its per-pixel
     * position and normal reads again.
     */
    public clearColormapForType(agentType: number): void {
        this.agentTypeToRgbComposite.delete(agentType);
        this.releaseLutRow(agentType);
    }

    /**
     * Drop every colormap and RGB composite. They belong to the trajectory
     * that declared them or was given them, so a new trajectory starts
     * without any.
     */
    public clearAllColormaps(): void {
        const agentTypes = new Set([
            ...this.agentTypeToColormap.keys(),
            ...this.agentTypeToRgbComposite.keys(),
        ]);
        agentTypes.forEach((agentType) => this.clearColormapForType(agentType));
    }

    /**
     * Register an RGB composite for an agent type: each channel's feature key
     * resolved to an index and a range, the same way a colormap's is. The type
     * gives up any LUT row it held. Returns null, having warned and changed
     * nothing, when the type does not declare one of the three keys.
     */
    private setRgbCompositeForType(
        agentType: number,
        spec: RgbCompositeSpec
    ): { lutAtlas: Float32Array; lutAtlasRows: number; lutRow: number } | null {
        const channelSpecs = [spec.red, spec.green, spec.blue];
        const indices = channelSpecs.map((channel) =>
            this.resolveFeatureIndex(agentType, channel.featureKey)
        );
        const missing = channelSpecs.filter((_, i) => indices[i] === -1);
        if (missing.length > 0) {
            const declared = this.getFeaturesForType(agentType)
                .map((feature) => feature.key)
                .join(", ");
            logger.warn(
                `Agent type ${agentType} does not declare ` +
                    missing.map((c) => `"${c.featureKey}"`).join(", ") +
                    `, so no RGB composite was registered for it. ` +
                    `It declares: [${declared}].`
            );
            return null;
        }
        const channels = channelSpecs.map((channel, i) => {
            const [min, max] = this.resolveRange(
                agentType,
                indices[i],
                channel.featureKey,
                channel.min,
                channel.max
            );
            return { featureIndex: indices[i], min, max };
        }) as [RgbChannelState, RgbChannelState, RgbChannelState];
        this.releaseLutRow(agentType);
        this.agentTypeToRgbComposite.set(agentType, { spec, channels });
        return {
            lutAtlas: this.lutAtlas,
            lutAtlasRows: this.lutAtlasRows,
            lutRow: -1,
        };
    }

    /** Drop a type's LUT colormap, releasing its atlas row (see clearColormapForType). */
    private releaseLutRow(agentType: number): void {
        const existing = this.agentTypeToColormap.get(agentType);
        if (!existing) {
            return;
        }
        this.agentTypeToColormap.delete(agentType);
        if (this.agentTypeToColormap.size === 0) {
            this.lutAtlas = new Float32Array(0);
            this.lutAtlasRows = 0;
            this.freeLutRows = [];
            return;
        }
        this.freeLutRows.push(existing.lutRow);
    }

    /**
     * Returns the colormap state for an agent type, or null if the type is
     * rendered with a solid color.
     */
    public getColormapInfoForType(agentType: number): ColormapTypeState | null {
        return this.agentTypeToColormap.get(agentType) ?? null;
    }

    /**
     * Returns the RGB composite state for an agent type, or null if the type
     * is not colored that way.
     */
    public getRgbCompositeInfoForType(
        agentType: number
    ): RgbCompositeTypeState | null {
        return this.agentTypeToRgbComposite.get(agentType) ?? null;
    }

    /** True if any type is colored by its features, by LUT or RGB composite. */
    public hasAnyColormap(): boolean {
        return (
            this.agentTypeToColormap.size > 0 ||
            this.agentTypeToRgbComposite.size > 0
        );
    }

    /**
     * Return the current LUT atlas. Each row is COLORMAP_ROW_ENTRIES RGBA
     * entries: the reserved "not applicable" entry followed by the ramp.
     * Caller may upload this to a `DataTexture` of size
     * `(COLORMAP_ROW_ENTRIES, lutAtlasRows)`.
     */
    public getLutAtlas(): {
        lutAtlas: Float32Array;
        lutAtlasRows: number;
        lutWidth: number;
    } {
        return {
            lutAtlas: this.lutAtlas,
            lutAtlasRows: this.lutAtlasRows,
            lutWidth: COLORMAP_ROW_ENTRIES,
        };
    }
}

export default ColorHandler;
