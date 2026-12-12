/* eslint-disable @typescript-eslint/no-explicit-any */
/* Reaches private members of VisGeometry and CompositePass to assert how
   often the color palette reaches the GPU, so the eslint rule is off here. */

import jsLogger from "js-logger";
import { DataTexture } from "three";

import VisGeometry from "../visGeometry/index.js";
import CompositePass from "../visGeometry/rendering/CompositePass.js";
import { ColorAssignment, GeometryDisplayType } from "../visGeometry/types.js";
import { EncodedTypeMapping } from "../simularium/types.js";

const palette = ["#000000", "#ff0000"];

const colorsBufferOf = (pass: CompositePass): DataTexture =>
    (pass as any).pass.material.uniforms.colorsBuffer.value;

/** A VisGeometry with updateScene stubbed out, which needs a GL context. */
const makeVisGeometry = (): VisGeometry => {
    const visGeometry = new VisGeometry(jsLogger.OFF);
    (visGeometry as any).updateScene = vi.fn();
    return visGeometry;
};

describe("CompositePass.updateColors", () => {
    test("it disposes the texture it replaces", () => {
        const pass = new CompositePass();
        pass.updateColors(2, new Float32Array(2 * 4));
        const first = colorsBufferOf(pass);
        const dispose = vi.spyOn(first, "dispose");

        pass.updateColors(3, new Float32Array(3 * 4));

        expect(dispose).toHaveBeenCalledTimes(1);
        expect(colorsBufferOf(pass)).not.toBe(first);
    });

    test("it uploads the colors it was given", () => {
        const pass = new CompositePass();
        const colorsData = new Float32Array([1, 0, 0, 1, 0, 1, 0, 1]);
        pass.updateColors(2, colorsData);

        const texture = colorsBufferOf(pass);
        expect(texture.image.width).toBe(2);
        expect(texture.image.data).toBe(colorsData);
        // needsUpdate is a write-only setter in three.js; it bumps version
        expect(texture.version).toBeGreaterThan(0);
    });

    test("the first call has no texture to dispose", () => {
        const pass = new CompositePass();
        expect(colorsBufferOf(pass)).toBeNull();
        expect(() => pass.updateColors(1, new Float32Array(4))).not.toThrow();
    });
});

describe("VisGeometry color uploads", () => {
    const assignments: ColorAssignment[] = [
        { agentIds: [0], color: "#ff0000" },
        { agentIds: [1], color: "#00ff00" },
        { agentIds: [2, 3], color: "#0000ff" },
    ];

    test("applyColorToAgents uploads the palette once, not once per assignment", () => {
        const visGeometry = makeVisGeometry();
        visGeometry.createMaterials(palette);
        const updateColors = vi.spyOn(visGeometry.renderer, "updateColors");

        visGeometry.applyColorToAgents(assignments);

        expect(updateColors).toHaveBeenCalledTimes(1);
    });

    test("the single upload carries every assignment", () => {
        const visGeometry = makeVisGeometry();
        visGeometry.createMaterials(palette);
        const updateColors = vi.spyOn(visGeometry.renderer, "updateColors");

        visGeometry.applyColorToAgents(assignments);

        // #ff0000 is already in the palette; the other two are appended
        const [numberOfColors] = updateColors.mock.calls[0];
        expect(numberOfColors).toBe(palette.length + 2);
        expect(visGeometry.colorHandler.agentTypeToColorId.size).toBe(4);
    });

    test("it still updates the scene when there is nothing to assign", () => {
        const visGeometry = makeVisGeometry();
        visGeometry.createMaterials(palette);
        const updateColors = vi.spyOn(visGeometry.renderer, "updateColors");

        visGeometry.applyColorToAgents([]);

        expect(updateColors).not.toHaveBeenCalled();
        expect((visGeometry as any).updateScene).toHaveBeenCalledTimes(1);
    });

    test("repeated color changes do not upload more than once each", () => {
        const visGeometry = makeVisGeometry();
        visGeometry.createMaterials(palette);
        const updateColors = vi.spyOn(visGeometry.renderer, "updateColors");

        for (let i = 0; i < 5; i++) {
            visGeometry.applyColorToAgents(assignments);
        }

        expect(updateColors).toHaveBeenCalledTimes(5);
    });
});

describe("VisGeometry.handleAgentGeometry and feature colormaps", () => {
    const typeMapping = (colormap?: unknown) =>
        ({
            0: {
                name: "a",
                geometry: {
                    displayType: GeometryDisplayType.SPHERE,
                    url: "",
                    color: "",
                    features: [{ key: "volume" }],
                    ...(colormap ? { colormap } : {}),
                },
            },
        }) as unknown as EncodedTypeMapping;

    const hasAnyColormap = (visGeometry: VisGeometry): boolean =>
        (visGeometry as any).colorHandler.hasAnyColormap();

    test("a colormap does not carry over to the next trajectory", () => {
        const visGeometry = makeVisGeometry();
        visGeometry.handleAgentGeometry(
            typeMapping({ name: "viridis", featureKey: "volume" })
        );
        expect(hasAnyColormap(visGeometry)).toBe(true);

        visGeometry.handleAgentGeometry(typeMapping());

        expect(hasAnyColormap(visGeometry)).toBe(false);
    });

    test("a colormap that cannot be built is ignored with a warning", () => {
        const visGeometry = makeVisGeometry();
        const warn = vi
            .spyOn((visGeometry as any).logger, "warn")
            .mockImplementation(() => undefined);

        visGeometry.handleAgentGeometry(
            typeMapping({ name: "not-a-colormap", featureKey: "volume" })
        );

        expect(warn).toHaveBeenCalledWith(
            expect.stringContaining("Ignoring the colormap")
        );
        expect(hasAnyColormap(visGeometry)).toBe(false);
        // the type is still mapped to its geometry
        expect((visGeometry as any).visGeomMap.get(0)).toBe(
            GeometryDisplayType.SPHERE
        );
    });
});
