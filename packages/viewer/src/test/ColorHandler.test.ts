/* eslint-disable @typescript-eslint/no-explicit-any */
/* NOTE: this file is testing many private
    methods and properties of VisGeometry.ts
    which we do by using (visGeometry as any) 
    so we need to disable the eslint rule here
*/

import jsLogger from "js-logger";
import ColorHandler from "../visGeometry/ColorHandler.js";
import { convertColorStringToNumber } from "../visGeometry/ColorHandler.js";
import { Color } from "three";

const warnSpy = () =>
    vi.spyOn(jsLogger.get("visgeometry"), "warn").mockImplementation(() => {
        /* keep the test output quiet */
    });

const initialColorData = ["#000000", "#000001", "#000002", "#000003"];
const colorHandler = new ColorHandler();

/**
 * The shared colorHandler above keeps its agent-type mapping between tests,
 * so anything that asserts on that mapping or on warn-once behaviour needs
 * its own instance.
 */
const freshHandler = (): ColorHandler => {
    const handler = new ColorHandler();
    handler.updateColorArray(initialColorData);
    return handler;
};

describe("ColorHandler", () => {
    beforeEach(() => {
        (colorHandler as any).updateColorArray(initialColorData);
    });
    describe("updateColorArray sizing", () => {
        test("sets colorsData with 4 values for each color", () => {
            expect((colorHandler as any).colorsData).toHaveLength(
                initialColorData.length * 4
            );
            expect((colorHandler as any).numberOfColors).toBe(
                initialColorData.length
            );
        });
    });
    describe("convertDataColorIndexToId", () => {
        test("it returns the index into the shorter, color as string, array", () => {
            expect((colorHandler as any).convertDataColorIndexToId(0)).toBe(0);
            expect((colorHandler as any).convertDataColorIndexToId(4)).toBe(1);
            expect((colorHandler as any).convertDataColorIndexToId(8)).toBe(2);
            expect((colorHandler as any).convertDataColorIndexToId(12)).toBe(3);
        });
        test("if the index is outside the the length of colorsData, it loops to the beginning", () => {
            expect((colorHandler as any).convertDataColorIndexToId(16)).toBe(0);
            expect((colorHandler as any).convertDataColorIndexToId(20)).toBe(1);
            expect((colorHandler as any).convertDataColorIndexToId(24)).toBe(2);
            expect((colorHandler as any).convertDataColorIndexToId(28)).toBe(3);
        });
        test("if the colorDataIndex is not divisible by 4, returns -1", () => {
            expect((colorHandler as any).convertDataColorIndexToId(1)).toBe(-1);
            expect((colorHandler as any).convertDataColorIndexToId(2)).toBe(-1);
            expect((colorHandler as any).convertDataColorIndexToId(3)).toBe(-1);
        });
    });
    describe("getColorDataIndex", () => {
        test("it returns the index into the colorData array of an existing color", () => {
            for (let i = 0; i < initialColorData.length; i++) {
                const colorNumber = convertColorStringToNumber(
                    initialColorData[i]
                );
                const newColor = [
                    ((colorNumber & 0x00ff0000) >> 16) / 255.0,
                    ((colorNumber & 0x0000ff00) >> 8) / 255.0,
                    ((colorNumber & 0x000000ff) >> 0) / 255.0,
                    1.0,
                ];
                expect((colorHandler as any).getColorDataIndex(newColor)).toBe(
                    i * 4
                );
            }
        });
        test("it returns -1 if the color is not found", () => {
            const colorNumber = convertColorStringToNumber("#000004");
            const newColor = [
                ((colorNumber & 0x00ff0000) >> 16) / 255.0,
                ((colorNumber & 0x0000ff00) >> 8) / 255.0,
                ((colorNumber & 0x000000ff) >> 0) / 255.0,
                1.0,
            ];
            expect((colorHandler as any).getColorDataIndex(newColor)).toBe(-1);
        });
    });

    describe("getColorById", () => {
        test("it returns the color as a string for a valid colorId", () => {
            for (let i = 0; i < initialColorData.length; i++) {
                const expectedColor = new Color(initialColorData[i]);
                const actualColor = (colorHandler as any).getColorById(i);
                expect(actualColor.r).toBeCloseTo(expectedColor.r, 0.0001);
                expect(actualColor.g).toBeCloseTo(expectedColor.g, 0.0001);
                expect(actualColor.b).toBeCloseTo(expectedColor.b, 0.0001);
            }
        });
        test("it returns the first color for an invalid colorId", () => {
            const actualColor = (colorHandler as any).getColorById(-1);

            expect(actualColor).toEqual((colorHandler as any).getColorById(0));
        });
        test("it warns and falls back to the first color if the id is out of range", () => {
            const warn = warnSpy();

            // this used to wrap by modulo and return colorId 1's color, which
            // is a real but wrong color, with nothing logged
            expect((colorHandler as any).getColorById(5)).toEqual(
                (colorHandler as any).getColorById(0)
            );
            expect(warn).toHaveBeenCalledTimes(1);
            expect(warn.mock.calls[0][0]).toContain("out of range");

            warn.mockRestore();
        });
    });

    describe("getColorIdForAgentType", () => {
        test("it warns once per unmapped agent type", () => {
            const handler = freshHandler();
            const warn = warnSpy();

            expect((handler as any).getColorIdForAgentType(7)).toBe(-1);
            expect((handler as any).getColorIdForAgentType(7)).toBe(-1);
            expect(warn).toHaveBeenCalledTimes(1);

            expect((handler as any).getColorIdForAgentType(8)).toBe(-1);
            expect(warn).toHaveBeenCalledTimes(2);

            warn.mockRestore();
        });

        test("it stops warning once the type is assigned a color", () => {
            const handler = freshHandler();
            const warn = warnSpy();

            handler.getColorInfoForAgentType(7);
            expect(warn).toHaveBeenCalledTimes(1);

            handler.setColorForAgentTypes([7], initialColorData[2]);
            handler.getColorInfoForAgentType(7);

            expect(warn).toHaveBeenCalledTimes(1);
            expect(handler.getColorInfoForAgentType(7).colorId).toBe(2);

            warn.mockRestore();
        });
    });

    describe("updateColorArray with an existing mapping", () => {
        test("color ids that are still in range survive a palette change", () => {
            const handler = freshHandler();
            handler.setColorForAgentTypes([3], initialColorData[1]);
            const warn = warnSpy();

            handler.updateColorArray(["#100000", "#100001", "#100002"]);

            expect(handler.agentTypeToColorId.get(3)).toBe(1);
            expect(warn).not.toHaveBeenCalled();
            // resolves against the new palette, not the old one
            expect(handler.getColorInfoForAgentType(3).color).toEqual(
                (handler as any).getColorById(1)
            );

            warn.mockRestore();
        });

        test("a mapping past the end of a new palette is dropped with a warning", () => {
            const handler = freshHandler();
            // a user color that is not in the palette is appended, so its id is
            // past the end of any palette the caller sets later
            handler.setColorForAgentTypes([3], "#abcdef");
            expect(handler.agentTypeToColorId.get(3)).toBe(
                initialColorData.length
            );

            const warn = warnSpy();
            handler.updateColorArray(initialColorData);

            expect(warn).toHaveBeenCalledTimes(1);
            expect(warn.mock.calls[0][0]).toContain("past the end");
            expect(handler.agentTypeToColorId.size).toBe(0);

            warn.mockRestore();
        });
    });
});
