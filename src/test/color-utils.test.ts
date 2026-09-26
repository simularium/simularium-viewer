import {
    convertColorStringToNumber,
    convertColorNumberToString,
} from "../visGeometry/ColorHandler.js";
import ColorHandler from "../visGeometry/ColorHandler.js";
import {
    buildColormapLut,
    sampleColormap,
    isBuiltInColormap,
    COLORMAP_LUT_SIZE,
    COLORMAP_LUT_FLOATS,
} from "../visGeometry/Colormaps.js";
import { ColormapSpec } from "../simularium/types.js";
import { Color } from "three";
import jsLogger from "js-logger";
import VisGeometry from "../visGeometry/index.js";
import { AgentData } from "../simularium/types.js";

const spec = (over: Partial<ColormapSpec> = {}): ColormapSpec => ({
    name: "viridis",
    featureKey: "volume",
    min: 0,
    max: 10,
    ...over,
});

/** The features every type in these tests declares. */
const FEATURES = [{ key: "volume" }, { key: "height" }];

const warnSpy = () =>
    vi.spyOn(jsLogger.get("visgeometry"), "warn").mockImplementation(() => {
        /* keep the test output quiet */
    });

/** setColormapForType returns null for an unknown key; these use known ones. */
const registered = (
    result: ReturnType<ColorHandler["setColormapForType"]>
): NonNullable<ReturnType<ColorHandler["setColormapForType"]>> => {
    expect(result).not.toBeNull();
    return result as NonNullable<typeof result>;
};

/** A handler where the given types all declare FEATURES. */
const handlerWithFeatures = (...agentTypes: number[]): ColorHandler => {
    const handler = new ColorHandler();
    agentTypes.forEach((t) => handler.setFeaturesForType(t, FEATURES));
    return handler;
};

const agentWithFeatures = (features: number[]): AgentData =>
    ({ ...VisGeometry.getNullAgent(), type: 7, features } as AgentData);

describe("VisGeometry color-utils", () => {
    describe("convertColorStringToNumber", () => {
        test("returns a color number as is", () => {
            expect(convertColorStringToNumber(16777215)).toEqual(16777215);
        });
        test("converts a hex color string to a base-16 number", () => {
            expect(convertColorStringToNumber("#ffffff")).toEqual(16777215);
        });
    });
    describe("convertColorNumberToString", () => {
        test("returns a color string as is", () => {
            expect(convertColorNumberToString("#ffffff")).toEqual("#ffffff");
        });
        test("converts a base-16 color number to a hex color string", () => {
            expect(convertColorNumberToString(16777215)).toEqual("#ffffff");
        });
    });

    describe("Colormaps", () => {
        test("isBuiltInColormap recognizes known names", () => {
            expect(isBuiltInColormap("viridis")).toBe(true);
            expect(isBuiltInColormap("turbo")).toBe(true);
            expect(isBuiltInColormap("gray")).toBe(true);
            expect(isBuiltInColormap("not-a-real-map")).toBe(false);
        });

        test("buildColormapLut produces a 256-entry RGBA LUT for built-ins", () => {
            const lut = buildColormapLut({
                name: "viridis",
                featureKey: "volume",
                min: 0,
                max: 1,
            });
            expect(lut).toBeInstanceOf(Float32Array);
            expect(lut.length).toBe(COLORMAP_LUT_FLOATS);
            // Alpha must be 1 in every entry
            for (let i = 0; i < COLORMAP_LUT_SIZE; i++) {
                expect(lut[i * 4 + 3]).toBe(1.0);
            }
        });

        test("gray ramp interpolates from black to white", () => {
            const lut = buildColormapLut({
                name: "gray",
                featureKey: "volume",
                min: 0,
                max: 1,
            });
            // index 0 => black
            expect(lut[0]).toBeCloseTo(0, 5);
            expect(lut[1]).toBeCloseTo(0, 5);
            expect(lut[2]).toBeCloseTo(0, 5);
            // last index => white
            const last = (COLORMAP_LUT_SIZE - 1) * 4;
            expect(lut[last + 0]).toBeCloseTo(1, 5);
            expect(lut[last + 1]).toBeCloseTo(1, 5);
            expect(lut[last + 2]).toBeCloseTo(1, 5);
            // midpoint should be ~0.5 gray
            const mid = Math.floor(COLORMAP_LUT_SIZE / 2) * 4;
            expect(lut[mid]).toBeGreaterThan(0.4);
            expect(lut[mid]).toBeLessThan(0.6);
        });

        test("custom stops override built-in name", () => {
            const spec: ColormapSpec = {
                name: "viridis",
                stops: [
                    [1, 0, 0],
                    [0, 0, 1],
                ],
                featureKey: "volume",
                min: 0,
                max: 1,
            };
            const start = sampleColormap(spec, 0);
            const end = sampleColormap(spec, 1);
            expect(start[0]).toBeCloseTo(1, 5);
            expect(start[2]).toBeCloseTo(0, 5);
            expect(end[0]).toBeCloseTo(0, 5);
            expect(end[2]).toBeCloseTo(1, 5);
        });

        test("sampleColormap clamps t outside [0,1]", () => {
            const spec: ColormapSpec = {
                name: "gray",
                featureKey: "volume",
                min: 0,
                max: 1,
            };
            const below = sampleColormap(spec, -1);
            const above = sampleColormap(spec, 2);
            expect(below[0]).toBeCloseTo(0, 5);
            expect(above[0]).toBeCloseTo(1, 5);
        });

        test("buildColormapLut throws for unknown name with no stops", () => {
            // Cast through unknown to bypass the ColormapName check for this
            // negative test.
            expect(() =>
                buildColormapLut({
                    name: "definitely-not-a-map" as unknown as never,
                    featureKey: "volume",
                    min: 0,
                    max: 1,
                })
            ).toThrow();
        });
    });

    describe("ColorHandler colormap mode", () => {
        test("setColormapForType registers a row in the LUT atlas", () => {
            const handler = handlerWithFeatures(0, 1, 2, 3, 5, 7, 99);
            const result = registered(
                handler.setColormapForType(7, {
                    name: "viridis",
                    featureKey: "volume",
                    min: 0,
                    max: 1,
                })
            );
            expect(result.lutRow).toBe(0);
            expect(result.lutAtlasRows).toBe(1);
            expect(result.lutAtlas.length).toBe(COLORMAP_LUT_FLOATS);
            const info = handler.getColormapInfoForType(7);
            expect(info).not.toBeNull();
            expect(info?.lutRow).toBe(0);
            expect(info?.featureIndex).toBe(0);
            expect(handler.hasAnyColormap()).toBe(true);
        });

        test("registering a second type appends a new atlas row", () => {
            const handler = handlerWithFeatures(0, 1, 2, 3, 5, 7, 99);
            handler.setColormapForType(1, {
                name: "viridis",
                featureKey: "volume",
                min: 0,
                max: 1,
            });
            const second = registered(
                handler.setColormapForType(2, {
                    name: "plasma",
                    featureKey: "height",
                    min: -1,
                    max: 1,
                })
            );
            expect(second.lutRow).toBe(1);
            expect(second.lutAtlasRows).toBe(2);
            expect(second.lutAtlas.length).toBe(2 * COLORMAP_LUT_FLOATS);
        });

        test("re-registering a type reuses its atlas row", () => {
            const handler = handlerWithFeatures(0, 1, 2, 3, 5, 7, 99);
            const first = registered(
                handler.setColormapForType(5, {
                    name: "viridis",
                    featureKey: "volume",
                    min: 0,
                    max: 1,
                })
            );
            const replaced = registered(
                handler.setColormapForType(5, {
                    name: "plasma",
                    featureKey: "volume",
                    min: 0,
                    max: 1,
                })
            );
            expect(replaced.lutRow).toBe(first.lutRow);
            expect(replaced.lutAtlasRows).toBe(1);
        });

        test("clearColormapForType removes the per-type mapping", () => {
            const handler = handlerWithFeatures(0, 1, 2, 3, 5, 7, 99);
            handler.setColormapForType(3, {
                name: "gray",
                featureKey: "volume",
                min: 0,
                max: 1,
            });
            handler.clearColormapForType(3);
            expect(handler.getColormapInfoForType(3)).toBeNull();
            expect(handler.hasAnyColormap()).toBe(false);
        });

        test("getLutAtlas exposes width and row count", () => {
            const handler = handlerWithFeatures(0, 1, 2, 3, 5, 7, 99);
            handler.setColormapForType(1, {
                name: "viridis",
                featureKey: "volume",
                min: 0,
                max: 1,
            });
            const atlas = handler.getLutAtlas();
            expect(atlas.lutWidth).toBe(COLORMAP_LUT_SIZE);
            expect(atlas.lutAtlasRows).toBe(1);
            expect(atlas.lutAtlas.length).toBe(COLORMAP_LUT_FLOATS);
        });
    });

    describe("LUT atlas row reuse", () => {
        test("set, clear, set on the same type keeps the atlas at one row", () => {
            const handler = handlerWithFeatures(0, 1, 2, 3, 5, 7, 99);
            for (let i = 0; i < 5; i++) {
                handler.setColormapForType(7, spec());
                expect(handler.getLutAtlas().lutAtlasRows).toBe(1);
                handler.clearColormapForType(7);
            }
            handler.setColormapForType(7, spec());
            expect(handler.getLutAtlas().lutAtlasRows).toBe(1);
        });

        test("a row released by one type is reused by the next", () => {
            const handler = handlerWithFeatures(0, 1, 2, 3, 5, 7, 99);
            handler.setColormapForType(1, spec());
            handler.setColormapForType(2, spec({ name: "plasma" }));
            expect(handler.getLutAtlas().lutAtlasRows).toBe(2);

            handler.clearColormapForType(1);
            const third = registered(
                handler.setColormapForType(3, spec({ name: "gray" }))
            );

            expect(third.lutRow).toBe(0);
            expect(third.lutAtlasRows).toBe(2);
            // type 2 keeps the row it was given
            expect(handler.getColormapInfoForType(2)?.lutRow).toBe(1);
        });

        test("clearing the last colormap drops the atlas entirely", () => {
            const handler = handlerWithFeatures(0, 1, 2, 3, 5, 7, 99);
            handler.setColormapForType(1, spec());
            handler.setColormapForType(2, spec());

            handler.clearColormapForType(1);
            expect(handler.getLutAtlas().lutAtlasRows).toBe(2);

            handler.clearColormapForType(2);
            // rows back to 0 so the composite pass can skip its texture reads
            expect(handler.getLutAtlas().lutAtlasRows).toBe(0);
            expect(handler.getLutAtlas().lutAtlas.length).toBe(0);
            expect(handler.hasAnyColormap()).toBe(false);
        });

        test("clearing a type that has no colormap is a no-op", () => {
            const handler = handlerWithFeatures(0, 1, 2, 3, 5, 7, 99);
            handler.setColormapForType(1, spec());
            handler.clearColormapForType(99);
            handler.clearColormapForType(99);

            expect(handler.getLutAtlas().lutAtlasRows).toBe(1);
            expect(handler.getColormapInfoForType(1)?.lutRow).toBe(0);
        });
    });

    describe("featureKey resolution", () => {
        test("a colormap resolves its key to the feature's record index", () => {
            const handler = handlerWithFeatures(7);
            const result = registered(
                handler.setColormapForType(7, spec({ featureKey: "height" }))
            );

            expect(result.lutRow).toBe(0);
            expect(handler.getColormapInfoForType(7)?.featureIndex).toBe(1);
        });

        test("an unknown key warns and registers nothing", () => {
            const handler = handlerWithFeatures(7);
            const warn = warnSpy();

            const result = handler.setColormapForType(
                7,
                spec({ featureKey: "not-a-feature" })
            );

            expect(result).toBeNull();
            expect(handler.getColormapInfoForType(7)).toBeNull();
            expect(handler.hasAnyColormap()).toBe(false);
            // the atlas is untouched, so no row was consumed
            expect(handler.getLutAtlas().lutAtlasRows).toBe(0);
            expect(warn).toHaveBeenCalledTimes(1);
            expect(warn.mock.calls[0][0]).toContain("not-a-feature");

            warn.mockRestore();
        });

        test("a type that declares no features cannot take a colormap", () => {
            const handler = new ColorHandler();
            const warn = warnSpy();

            expect(handler.setColormapForType(7, spec())).toBeNull();

            warn.mockRestore();
        });

        test("the same key resolves to different indices on different types", () => {
            const handler = new ColorHandler();
            handler.setFeaturesForType(1, [{ key: "volume" }, { key: "age" }]);
            handler.setFeaturesForType(2, [{ key: "age" }, { key: "volume" }]);

            registered(
                handler.setColormapForType(1, spec({ featureKey: "age" }))
            );
            registered(
                handler.setColormapForType(2, spec({ featureKey: "age" }))
            );

            expect(handler.getColormapInfoForType(1)?.featureIndex).toBe(1);
            expect(handler.getColormapInfoForType(2)?.featureIndex).toBe(0);
        });
    });

    describe("colormap range resolution", () => {
        const withRanges = (): ColorHandler => {
            const handler = new ColorHandler();
            handler.setFeaturesForType(7, [
                { key: "volume", min: 2, max: 20 },
                { key: "height" },
            ]);
            return handler;
        };

        test("the spec's own min and max win", () => {
            const handler = withRanges();
            registered(handler.setColormapForType(7, spec({ min: 0, max: 1 })));

            const info = handler.getColormapInfoForType(7);
            expect([info?.min, info?.max]).toEqual([0, 1]);
        });

        test("without them, the feature's own range is used", () => {
            const handler = withRanges();
            registered(
                handler.setColormapForType(7, {
                    name: "viridis",
                    featureKey: "volume",
                })
            );

            const info = handler.getColormapInfoForType(7);
            expect([info?.min, info?.max]).toEqual([2, 20]);
        });

        test("with neither, it warns and falls back to 0..1", () => {
            const handler = withRanges();
            const warn = warnSpy();

            registered(
                handler.setColormapForType(7, {
                    name: "viridis",
                    featureKey: "height",
                })
            );

            const info = handler.getColormapInfoForType(7);
            expect([info?.min, info?.max]).toEqual([0, 1]);
            expect(warn).toHaveBeenCalledTimes(1);
            expect(warn.mock.calls[0][0]).toContain("no min/max");

            warn.mockRestore();
        });
    });

    describe("nanColor", () => {
        test("it is written at LUT entry 0 so the shader needs no change", () => {
            const handler = handlerWithFeatures(7);
            registered(
                handler.setColormapForType(7, spec({ nanColor: "#ff00ff" }))
            );

            const expected = new Color("#ff00ff");
            const { lutAtlas } = handler.getLutAtlas();
            expect(lutAtlas[0]).toBeCloseTo(expected.r, 5);
            expect(lutAtlas[1]).toBeCloseTo(expected.g, 5);
            expect(lutAtlas[2]).toBeCloseTo(expected.b, 5);
            expect(lutAtlas[3]).toBe(1);
            // the rest of the ramp is untouched
            expect(lutAtlas[4]).not.toBeCloseTo(expected.r, 5);
        });

        test("without it, LUT entry 0 stays the bottom of the ramp", () => {
            const handler = handlerWithFeatures(7);
            registered(handler.setColormapForType(7, spec()));

            const { lutAtlas } = handler.getLutAtlas();
            const bottom = sampleColormap(spec(), 0);
            expect(lutAtlas[0]).toBeCloseTo(bottom[0], 5);
            expect(lutAtlas[1]).toBeCloseTo(bottom[1], 5);
            expect(lutAtlas[2]).toBeCloseTo(bottom[2], 5);
        });
    });

    describe("VisGeometry.getInstanceFeature", () => {
        const solid: [number, number] = [0, 1];
        let visGeometry: VisGeometry;

        beforeEach(() => {
            visGeometry = new VisGeometry(jsLogger.OFF);
            visGeometry.colorHandler.setFeaturesForType(7, FEATURES);
            visGeometry.colorHandler.setColormapForType(7, spec());
        });

        const featureFor = (features: number[]): [number, number] =>
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            (visGeometry as any).getInstanceFeature(
                7,
                agentWithFeatures(features)
            );

        test("a finite value maps into the colormap row", () => {
            // min 0, max 10, so 2.5 normalizes to 0.25; row 0 encodes as 2
            expect(featureFor([2.5])).toEqual([0.25, 2]);
        });

        test("a value outside the range clamps without leaving the row", () => {
            expect(featureFor([-5])).toEqual([0, 2]);
            expect(featureFor([50])).toEqual([1, 2]);
        });

        test("NaN renders solid rather than reaching the shader", () => {
            expect(featureFor([NaN])).toEqual(solid);
        });

        test("Infinity renders solid", () => {
            expect(featureFor([Infinity])).toEqual(solid);
            expect(featureFor([-Infinity])).toEqual(solid);
        });

        test("a missing feature index renders solid", () => {
            expect(featureFor([])).toEqual(solid);
        });

        test("NaN renders in nanColor when the colormap declares one", () => {
            const vg = new VisGeometry(jsLogger.OFF);
            vg.colorHandler.setFeaturesForType(7, FEATURES);
            vg.colorHandler.setColormapForType(
                7,
                spec({ nanColor: "#ff00ff" })
            );

            // value 0 on the type's row, where nanColor sits in the LUT
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            const result = (vg as any).getInstanceFeature(
                7,
                agentWithFeatures([NaN])
            );
            expect(result).toEqual([0, 2]);
        });

        test("a type with no colormap renders solid", () => {
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            const result = (visGeometry as any).getInstanceFeature(
                99,
                agentWithFeatures([2.5])
            );
            expect(result).toEqual(solid);
        });
    });
});
