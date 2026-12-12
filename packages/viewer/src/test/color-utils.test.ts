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
    COLORMAP_NAN_INDEX,
    COLORMAP_RAMP_OFFSET,
    COLORMAP_ROW_ENTRIES,
    packRgbComposite,
    RGB_COMPOSITE_LEVELS,
    RGB_COMPOSITE_SENTINEL,
    RgbChannelState,
} from "../visGeometry/Colormaps.js";
import { ColormapSpec, RgbCompositeSpec } from "../simularium/types.js";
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

const rgbSpec = (over: Partial<RgbCompositeSpec> = {}): RgbCompositeSpec => ({
    mode: "rgb",
    red: { featureKey: "volume", min: 0, max: 10 },
    green: { featureKey: "height", min: 0, max: 1 },
    blue: { featureKey: "volume", min: 0, max: 100 },
    ...over,
});

const agentWithFeatures = (features: number[]): AgentData =>
    ({ ...VisGeometry.getNullAgent(), type: 7, features }) as AgentData;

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
            // Alpha must be 1 in every entry, NaN entry included
            for (let i = 0; i < COLORMAP_ROW_ENTRIES; i++) {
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
            // first ramp entry => black (entry 0 is the reserved NaN slot)
            const first = COLORMAP_RAMP_OFFSET * 4;
            expect(lut[first + 0]).toBeCloseTo(0, 5);
            expect(lut[first + 1]).toBeCloseTo(0, 5);
            expect(lut[first + 2]).toBeCloseTo(0, 5);
            // last ramp entry => white
            const last = (COLORMAP_RAMP_OFFSET + COLORMAP_LUT_SIZE - 1) * 4;
            expect(lut[last + 0]).toBeCloseTo(1, 5);
            expect(lut[last + 1]).toBeCloseTo(1, 5);
            expect(lut[last + 2]).toBeCloseTo(1, 5);
            // midpoint should be ~0.5 gray
            const mid =
                (COLORMAP_RAMP_OFFSET + Math.floor(COLORMAP_LUT_SIZE / 2)) * 4;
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

        test("clearAllColormaps drops colormaps and RGB composites", () => {
            const handler = handlerWithFeatures(1, 2);
            registered(handler.setColormapForType(1, spec()));
            registered(handler.setColormapForType(2, rgbSpec()));

            handler.clearAllColormaps();

            expect(handler.hasAnyColormap()).toBe(false);
            expect(handler.getLutAtlas().lutAtlasRows).toBe(0);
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
            expect(atlas.lutWidth).toBe(COLORMAP_ROW_ENTRIES);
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
        /**
         * The column the composite shader reads, for a given per-instance
         * feature value. Mirrors the GLSL in CompositePass so the two cannot
         * drift apart silently; jsdom cannot compile the real shader.
         */
        const shaderColumn = (
            rawFeature: number,
            rowEntries: number
        ): number => {
            if (rawFeature < 0) {
                return COLORMAP_NAN_INDEX;
            }
            const v = Math.max(0, Math.min(1, rawFeature));
            return 1 + Math.floor(v * (rowEntries - 2) + 0.5);
        };

        test("it is written to the row's reserved NaN entry", () => {
            const handler = handlerWithFeatures(7);
            registered(
                handler.setColormapForType(7, spec({ nanColor: "#ff00ff" }))
            );

            const expected = new Color("#ff00ff");
            const { lutAtlas } = handler.getLutAtlas();
            const at = COLORMAP_NAN_INDEX * 4;
            expect(lutAtlas[at + 0]).toBeCloseTo(expected.r, 5);
            expect(lutAtlas[at + 1]).toBeCloseTo(expected.g, 5);
            expect(lutAtlas[at + 2]).toBeCloseTo(expected.b, 5);
            expect(lutAtlas[at + 3]).toBe(1);
        });

        test("it is stored as written, like the palette colors", () => {
            const handler = handlerWithFeatures(7);
            registered(
                handler.setColormapForType(7, spec({ nanColor: "#808080" }))
            );

            const { lutAtlas } = handler.getLutAtlas();
            const at = COLORMAP_NAN_INDEX * 4;
            // 0x80 / 255. Converted to linear it would be about 0.216.
            expect(lutAtlas[at + 0]).toBeCloseTo(128 / 255, 5);
            expect(lutAtlas[at + 1]).toBeCloseTo(128 / 255, 5);
            expect(lutAtlas[at + 2]).toBeCloseTo(128 / 255, 5);
        });

        test("the bottom of the ramp is a separate entry from the NaN entry", () => {
            const handler = handlerWithFeatures(7);
            registered(
                handler.setColormapForType(7, spec({ nanColor: "#ff00ff" }))
            );

            const { lutAtlas, lutWidth } = handler.getLutAtlas();
            const nanAt = shaderColumn(-1, lutWidth) * 4;
            // a real value sitting exactly at the bottom of its range
            const bottomAt = shaderColumn(0, lutWidth) * 4;
            expect(bottomAt).not.toBe(nanAt);

            const nan = new Color("#ff00ff");
            const bottom = sampleColormap(spec(), 0);
            // the bottom of the ramp renders the ramp, not the nanColor
            expect(lutAtlas[bottomAt + 0]).toBeCloseTo(bottom[0], 5);
            expect(lutAtlas[bottomAt + 1]).toBeCloseTo(bottom[1], 5);
            expect(lutAtlas[bottomAt + 2]).toBeCloseTo(bottom[2], 5);
            expect(lutAtlas[bottomAt + 0]).not.toBeCloseTo(nan.r, 3);
        });

        test("every normalized value in range avoids the NaN entry", () => {
            const { lutWidth } = handlerWithFeatures(7).getLutAtlas();
            const rowEntries = lutWidth || 257;
            for (let i = 0; i <= 1000; i++) {
                expect(shaderColumn(i / 1000, rowEntries)).not.toBe(
                    COLORMAP_NAN_INDEX
                );
            }
            expect(shaderColumn(-1, rowEntries)).toBe(COLORMAP_NAN_INDEX);
        });

        test("the top of the ramp stays inside the row", () => {
            const handler = handlerWithFeatures(7);
            registered(handler.setColormapForType(7, spec()));
            const { lutWidth } = handler.getLutAtlas();
            expect(shaderColumn(1, lutWidth)).toBe(lutWidth - 1);
        });

        test("without it, the NaN entry mirrors the bottom of the ramp", () => {
            const handler = handlerWithFeatures(7);
            registered(handler.setColormapForType(7, spec()));

            const { lutAtlas } = handler.getLutAtlas();
            const bottom = sampleColormap(spec(), 0);
            const at = COLORMAP_NAN_INDEX * 4;
            expect(lutAtlas[at + 0]).toBeCloseTo(bottom[0], 5);
            expect(lutAtlas[at + 1]).toBeCloseTo(bottom[1], 5);
            expect(lutAtlas[at + 2]).toBeCloseTo(bottom[2], 5);
        });
    });

    describe("packRgbComposite", () => {
        const unit = (featureIndex: number): RgbChannelState => ({
            featureIndex,
            min: 0,
            max: 1,
        });
        const channels: [RgbChannelState, RgbChannelState, RgbChannelState] = [
            unit(0),
            unit(1),
            unit(2),
        ];
        const L = RGB_COMPOSITE_LEVELS;

        test("full scale on every channel packs to the maximum", () => {
            expect(packRgbComposite([1, 1, 1], channels)).toBe(
                L * 16384 + L * 128 + L
            );
        });

        test("each channel lands in its own bit field", () => {
            expect(packRgbComposite([1, 0, 0], channels)).toBe(L * 16384);
            expect(packRgbComposite([0, 1, 0], channels)).toBe(L * 128);
            expect(packRgbComposite([0, 0, 1], channels)).toBe(L);
        });

        test("values normalize on each channel's own range and clamp", () => {
            const wide: [RgbChannelState, RgbChannelState, RgbChannelState] = [
                { featureIndex: 0, min: 0, max: 10 },
                unit(1),
                unit(2),
            ];
            // 5 of 10 is half scale; 50 of 10 clamps to full; -5 clamps to 0
            expect(packRgbComposite([5, 0, 0], wide)).toBe(
                Math.round(0.5 * L) * 16384
            );
            expect(packRgbComposite([50, 0, 0], wide)).toBe(L * 16384);
            expect(packRgbComposite([-5, 0, 0], wide)).toBe(0);
        });

        test("NaN, Infinity and a missing feature contribute zero", () => {
            expect(packRgbComposite([NaN, 1, 1], channels)).toBe(L * 128 + L);
            expect(packRgbComposite([1, Infinity, 1], channels)).toBe(
                L * 16384 + L
            );
            expect(packRgbComposite([1, 1], channels)).toBe(
                L * 16384 + L * 128
            );
        });

        test("the packed value stays below 2^21, where float32 is exact", () => {
            expect(packRgbComposite([1, 1, 1], channels)).toBeLessThan(2 ** 21);
        });
    });

    describe("ColorHandler RGB composite mode", () => {
        test("registers channels resolved to indices and ranges, holding no row", () => {
            const handler = handlerWithFeatures(7);
            const result = registered(handler.setColormapForType(7, rgbSpec()));
            expect(result.lutRow).toBe(-1);
            expect(result.lutAtlasRows).toBe(0);
            const info = handler.getRgbCompositeInfoForType(7);
            expect(info?.channels).toEqual([
                { featureIndex: 0, min: 0, max: 10 },
                { featureIndex: 1, min: 0, max: 1 },
                { featureIndex: 0, min: 0, max: 100 },
            ]);
            expect(handler.getColormapInfoForType(7)).toBeNull();
            expect(handler.hasAnyColormap()).toBe(true);
        });

        test("an unknown channel key warns and registers nothing", () => {
            const warn = warnSpy();
            const handler = handlerWithFeatures(7);
            const result = handler.setColormapForType(
                7,
                rgbSpec({ green: { featureKey: "nope" } })
            );
            expect(result).toBeNull();
            expect(handler.getRgbCompositeInfoForType(7)).toBeNull();
            expect(handler.hasAnyColormap()).toBe(false);
            expect(warn).toHaveBeenCalledTimes(1);
            expect(warn.mock.calls[0][0]).toContain('"nope"');
            warn.mockRestore();
        });

        test("a channel without a range falls back to the feature's own", () => {
            const handler = new ColorHandler();
            handler.setFeaturesForType(7, [
                { key: "volume", min: 2, max: 4 },
                { key: "height" },
            ]);
            registered(
                handler.setColormapForType(
                    7,
                    rgbSpec({
                        red: { featureKey: "volume" },
                        green: { featureKey: "volume" },
                        blue: { featureKey: "volume" },
                    })
                )
            );
            const info = handler.getRgbCompositeInfoForType(7);
            expect(info?.channels[0]).toEqual({
                featureIndex: 0,
                min: 2,
                max: 4,
            });
        });

        test("switching a type from LUT to RGB releases its atlas row", () => {
            const handler = handlerWithFeatures(7);
            handler.setColormapForType(7, spec());
            expect(handler.getLutAtlas().lutAtlasRows).toBe(1);
            registered(handler.setColormapForType(7, rgbSpec()));
            expect(handler.getColormapInfoForType(7)).toBeNull();
            expect(handler.getLutAtlas().lutAtlasRows).toBe(0);
        });

        test("switching a type from RGB to LUT drops the composite", () => {
            const handler = handlerWithFeatures(7);
            handler.setColormapForType(7, rgbSpec());
            registered(handler.setColormapForType(7, spec()));
            expect(handler.getRgbCompositeInfoForType(7)).toBeNull();
            expect(handler.getColormapInfoForType(7)?.lutRow).toBe(0);
        });

        test("clearColormapForType removes the composite", () => {
            const handler = handlerWithFeatures(7);
            handler.setColormapForType(7, rgbSpec());
            handler.clearColormapForType(7);
            expect(handler.getRgbCompositeInfoForType(7)).toBeNull();
            expect(handler.hasAnyColormap()).toBe(false);
        });
    });

    describe("VisGeometry.getInstanceFeature for an RGB composite", () => {
        test("returns the packed channels and the sentinel row", () => {
            const vg = new VisGeometry(jsLogger.OFF);
            vg.colorHandler.setFeaturesForType(7, FEATURES);
            vg.colorHandler.setColormapForType(7, rgbSpec());
            // red: 5 of [0,10] = half; green: 1 of [0,1] = full; blue: 5 of [0,100]
            const expected = packRgbComposite(
                [5, 1],
                [
                    { featureIndex: 0, min: 0, max: 10 },
                    { featureIndex: 1, min: 0, max: 1 },
                    { featureIndex: 0, min: 0, max: 100 },
                ]
            );
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            const result = (vg as any).getInstanceFeature(
                7,
                agentWithFeatures([5, 1])
            );
            expect(result).toEqual([expected, RGB_COMPOSITE_SENTINEL]);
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

            // the negative sentinel on the type's row: the shader reads the
            // row's reserved NaN entry for it
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            const result = (vg as any).getInstanceFeature(
                7,
                agentWithFeatures([NaN])
            );
            expect(result).toEqual([-1, 2]);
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
