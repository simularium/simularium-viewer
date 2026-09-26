import { map, round, isEqual } from "lodash";
import jsLogger from "js-logger";
import { Color } from "three";
import { AgentColorInfo } from "./types.js";

// Shares the level VisGeometry sets on this named logger.
const logger = jsLogger.get("visgeometry");

export interface ColorArrayAndCount {
    colorArray: Float32Array;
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

export const checkHexColor = (color: string): string => {
    const hexColorCodeRegex = /^#([A-Fa-f0-9]{6}|[A-Fa-f0-9]{3})$/;
    if (!hexColorCodeRegex.test(color)) {
        throw new Error("Invalid color code");
    }
    return color;
};

class ColorHandler {
    public agentTypeToColorId: Map<number, number>;
    private colorsData: Float32Array;
    /** agent types already reported as unmapped, so we warn once each */
    private warnedUnknownTypes: Set<number>;

    constructor() {
        this.agentTypeToColorId = new Map<number, number>();
        // will be set by makeColorDataArray, but need to initialize
        // so that typescript doesn't complain
        this.colorsData = new Float32Array(0);
        this.warnedUnknownTypes = new Set<number>();
    }

    private get numberOfColors(): number {
        return this.colorsData.length / 4;
    }

    private makeColorDataArray(colors: (number | string)[]): Float32Array {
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
}

export default ColorHandler;
