import { FrontEndError } from "../simularium/FrontEndError.js";
import {
    makeMissingDisplayTypeErrorMessage,
    makeMissingUrlErrorMessage,
    sanitizeAgentMapGeometryData,
    updateTrajectoryFileInfoFormat,
} from "../simularium/versionHandlers.js";
import { GeometryDisplayType } from "../visGeometry/types.js";
import { ColormapSpec, FeatureSpec } from "../simularium/types.js";

const invalidVersionData = {
    connId: "7496831076a233f0-2c337fed-4493-ad92-79f194744174ba05635426fd",
    msgType: 13,
    size: {
        x: 100,
        y: 100,
        z: 100,
    },
    spatialUnitFactorMeters: 1e-6,
    timeStepSize: 0.1,
    totalSteps: 150,
    typeMapping: {
        "0": {
            name: "Actin",
        },
        "1": {
            name: "Budding vesicle",
        },
    },
    version: 999.9,
};

const v1Data = {
    connId: "7496831076a233f0-2c337fed-4493-ad92-79f194744174ba05635426fd",
    msgType: 13,
    size: {
        x: 100,
        y: 100,
        z: 100,
    },
    spatialUnitFactorMeters: 1.5e-9,
    timeStepSize: 0.1,
    totalSteps: 150,
    typeMapping: {
        "0": {
            name: "Actin",
        },
        "1": {
            name: "Budding vesicle",
        },
    },
    version: 1,
};

const v2Data = {
    connId: "7496831076a233f0-2c337fed-4493-ad92-79f194744174ba05635426fd",
    msgType: 13,
    size: {
        x: 100,
        y: 100,
        z: 100,
    },
    cameraDefault: {
        position: {
            x: 0,
            y: 0,
            z: 120,
        },
        lookAtPosition: {
            x: 0,
            y: 0,
            z: 0,
        },
        upVector: {
            x: 0,
            y: 1,
            z: 0,
        },
        fovDegrees: 75,
    },
    spatialUnits: {
        magnitude: 1.5,
        name: "nm",
    },
    timeUnits: {
        magnitude: 1,
        name: "s",
    },
    timeStepSize: 0.1,
    totalSteps: 150,
    typeMapping: {
        "0": {
            name: "Actin",
        },
        "1": {
            name: "Budding vesicle",
        },
    },
    version: 2,
};

const typeMappingWithGeo = {
    "0": {
        name: "Actin",
        geometry: {
            displayType: GeometryDisplayType.PDB,
            color: "#fff",
            url: "url-to-data",
        },
    },
    "1": {
        name: "Budding vesicle",
        geometry: {
            displayType: GeometryDisplayType.PDB,
            color: "#fff",
            url: "url-to-data",
        },
    },
};

const typeMappingWithDefaultGeo = {
    "0": {
        name: "Actin",
        geometry: {
            displayType: GeometryDisplayType.SPHERE,
            color: "",
            url: "",
        },
    },
    "1": {
        name: "Budding vesicle",
        geometry: {
            displayType: GeometryDisplayType.SPHERE,
            color: "",
            url: "",
        },
    },
};

const typeMappingNoGeo = {
    "0": {
        name: "Actin",
    },
    "1": {
        name: "Budding vesicle",
    },
};

const typeMappingMissingDisplayType = {
    "0": {
        name: "Actin",
        geometry: {
            color: "",
            url: "url",
        },
    },
    "1": {
        name: "Budding vesicle",
        geometry: {
            color: "",
            url: "url",
        },
    },
};

const typeMappingMissingUrl = {
    "0": {
        name: "Actin",
        geometry: {
            color: "",
            displayType: GeometryDisplayType.OBJ,
            url: "",
        },
    },
    "1": {
        name: "Budding vesicle",
        geometry: {
            color: "",
            displayType: GeometryDisplayType.PDB,
            url: "",
        },
    },
};

const v3Data = {
    ...v2Data,
    typeMapping: typeMappingWithDefaultGeo,
    version: 3,
};

// The latest format is version 4; updateTrajectoryFileInfoFormat rewrites
// `version` to it, so every conversion test compares against this shape.
const latestData = {
    ...v3Data,
    version: 4,
};

const actinColormap: ColormapSpec = {
    name: "viridis",
    featureKey: "volume",
    min: 0,
    max: 10,
};

const actinFeatures: FeatureSpec[] = [
    { key: "volume", name: "Volume", unit: "um^3", min: 0, max: 10 },
    { key: "height", type: "continuous" },
];

const typeMappingWithFeatures = {
    "0": {
        name: "Actin",
        geometry: {
            displayType: GeometryDisplayType.SPHERE,
            color: "",
            url: "",
            features: actinFeatures,
            colormap: actinColormap,
        },
    },
    "1": {
        name: "Budding vesicle",
        geometry: {
            displayType: GeometryDisplayType.SPHERE,
            color: "",
            url: "",
        },
    },
};

const v4Data = {
    ...v2Data,
    typeMapping: typeMappingWithFeatures,
    version: 4,
};

describe("Version handlers", () => {
    describe("makeUrlErrorMessage", () => {
        test("it will create an error message for the user given an empty string fro the url", () => {
            const key = "1";
            const url = "";
            const message = makeMissingDisplayTypeErrorMessage(key, url);
            expect(message).toEqual(
                `No typeMapping[${key}].geometry.displayType. Geometry will default to spheres`
            );
        });
        test("it will create an error message for the user if there is a url", () => {
            const key = "1";
            const url = "url-to-geo.com";
            const message = makeMissingDisplayTypeErrorMessage(key, url);
            expect(message).toEqual(
                `Missing typeMapping[${key}].geometry.displayType, so we couldn't request ${url}. Geometry will default to spheres`
            );
        });
    });
    describe("makeMissingUrlErrorMessage", () => {
        test("it will create a message for the user if the url is missing but the displayType was PDB or OBJ", () => {
            const key = "1";
            const displayType = GeometryDisplayType.OBJ;
            const message = makeMissingUrlErrorMessage(key, displayType);
            expect(message).toEqual(
                `DisplayType was ${displayType} but missing typeMapping[${key}].geometry.url, so we couldn't request the file. Geometry will default to spheres`
            );
        });
    });
    describe("sanitizeAgentMapGeometryData", () => {
        test("it returns back the same data if it already has geometry data per agent", () => {
            const result = sanitizeAgentMapGeometryData(typeMappingWithGeo);
            expect(result).toEqual(typeMappingWithGeo);
        });
        test("it adds in default geo data if none is provided", () => {
            const result = sanitizeAgentMapGeometryData(typeMappingNoGeo);
            expect(result).toEqual(typeMappingWithDefaultGeo);
        });
        test("it converts to the default geo data if displayType is missing", () => {
            const result = sanitizeAgentMapGeometryData(
                typeMappingMissingDisplayType
            );
            expect(result).toEqual(typeMappingWithDefaultGeo);
        });
        test("it will pass up an error message if there is a url but no displayType", () => {
            let message = "";
            const onError = (error: FrontEndError) => (message = error.message);
            sanitizeAgentMapGeometryData(
                typeMappingMissingDisplayType,
                onError
            );
            expect(message).toContain("Geometry will default to spheres");
        });
        test("it will return default geometry if there is a url but displayType is OBJ or PDB ", () => {
            const result = sanitizeAgentMapGeometryData(typeMappingMissingUrl);
            expect(result).toEqual(typeMappingWithDefaultGeo);
        });
        test("it will pass up an error message if there is a url but displayType is OBJ or PDB ", () => {
            let message = "";
            const onError = (error: FrontEndError) => (message = error.message);
            sanitizeAgentMapGeometryData(typeMappingMissingUrl, onError);
            expect(message).toContain("Geometry will default to spheres");
        });
        test("it passes v4 features and colormap through untouched", () => {
            const result = sanitizeAgentMapGeometryData(
                typeMappingWithFeatures
            );
            expect(result).toEqual(typeMappingWithFeatures);
            expect(result[0].geometry.features).toEqual(actinFeatures);
            expect(result[0].geometry.colormap).toEqual(actinColormap);
            // a type with no features is left without them
            expect(result[1].geometry.features).toBeUndefined();
            expect(result[1].geometry.colormap).toBeUndefined();
        });
        test("it drops featureNames with a warning", () => {
            const warn = vi
                .spyOn(console, "warn")
                .mockImplementation(() => undefined);
            const result = sanitizeAgentMapGeometryData({
                "0": {
                    name: "Actin",
                    geometry: {
                        displayType: GeometryDisplayType.SPHERE,
                        color: "",
                        url: "",
                        featureNames: ["volume", "height"],
                    },
                },
            });

            expect(warn).toHaveBeenCalledTimes(1);
            expect(warn.mock.calls[0][0]).toContain("featureNames");
            expect(result[0].geometry).not.toHaveProperty("featureNames");
            expect(result[0].geometry.features).toBeUndefined();

            warn.mockRestore();
        });
    });
    describe("updateTrajectoryFileInfoFormat", () => {
        test("it throws error if data has invalid version", () => {
            const msg = invalidVersionData;
            const conversion = () => {
                updateTrajectoryFileInfoFormat(msg);
            };
            expect(conversion).toThrowError(RangeError);
        });
        test("it returns v4(latest) data as is", () => {
            const msg = v4Data;
            const output = updateTrajectoryFileInfoFormat(msg);
            expect(output).toEqual(v4Data);
        });
        test("it converts v1 data to latest format", () => {
            const msg = v1Data;
            const output = updateTrajectoryFileInfoFormat(msg);
            expect(output).toEqual(latestData);
        });
        test("it converts v2 data to latest format", () => {
            const msg = v2Data;
            const output = updateTrajectoryFileInfoFormat(msg);
            expect(output).toEqual(latestData);
        });
        test("it converts v3 data to latest format", () => {
            const msg = v3Data;
            const output = updateTrajectoryFileInfoFormat(msg);
            expect(output).toEqual(latestData);
        });
    });
});
