import { mapValues, omit } from "lodash";
import * as si from "si-prefix";

import { DEFAULT_CAMERA_SPEC_PERSPECTIVE } from "../constants.js";
import { FrontEndError, ErrorLevel } from "./FrontEndError.js";
import {
    AgentDisplayDataWithGeometry,
    FeatureColorSpec,
    FeatureSpec,
    TrajectoryFileInfo,
    TrajectoryFileInfoAny,
    TrajectoryFileInfoV1,
} from "./types.js";
import { GeometryDisplayType } from "../visGeometry/types.js";

// the data may come in missing any of these values
export interface AgentTypeVisDataPreProcessing {
    displayType?: GeometryDisplayType;
    url?: string;
    color?: string;
    features?: FeatureSpec[];
    colormap?: FeatureColorSpec;
    /** Dropped with a warning: superseded by `features` before v4 shipped. */
    featureNames?: string[];
}

export interface AgentDisplayDataPreProcessing {
    name: string;
    geometry?: AgentTypeVisDataPreProcessing;
}
export interface EncodedTypeMappingPreProcessing {
    [key: number]: AgentDisplayDataPreProcessing;
}
/*
Handles different trajectory file format versions.
Currently supported versions: 1, 2, 3, 4
Version 4 adds optional per-agent feature values and per-type colormaps.
*/
const LATEST_VERSION = 4;
const VERSION_NUM_ERROR = "Invalid version number in TrajectoryFileInfo:";
export const makeMissingDisplayTypeErrorMessage = (
    key: string,
    url: string
): string => {
    if (url) {
        return `Missing typeMapping[${key}].geometry.displayType, so we couldn't request ${url}. Geometry will default to spheres`;
    } else {
        return `No typeMapping[${key}].geometry.displayType. Geometry will default to spheres`;
    }
};

export const makeMissingUrlErrorMessage = (
    key: string,
    displayType: GeometryDisplayType.PDB | GeometryDisplayType.OBJ
): string => {
    return `DisplayType was ${displayType} but missing typeMapping[${key}].geometry.url, so we couldn't request the file. Geometry will default to spheres`;
};

export const sanitizeAgentMapGeometryData = (
    typeMapping: EncodedTypeMappingPreProcessing,
    onError?: (error: FrontEndError) => void
): { [key: number]: AgentDisplayDataWithGeometry } => {
    return mapValues(
        typeMapping,
        (value: AgentDisplayDataPreProcessing, key) => {
            let geometry = {};
            if (value.geometry) {
                let url = value.geometry.url || "";
                let { displayType } = value.geometry;
                if (!displayType) {
                    // we're relying on the data to have a displayType to tell us what sort of data the url is pointing at
                    // if the user fails to provide the displayType, we'll default to loading a sphere, and clear out the url
                    const message = makeMissingDisplayTypeErrorMessage(
                        key,
                        url
                    );
                    if (onError) {
                        onError(new FrontEndError(message, ErrorLevel.WARNING));
                    } else {
                        console.log(message);
                    }
                    url = "";
                    displayType = GeometryDisplayType.SPHERE;
                } else if (
                    !url &&
                    (displayType === GeometryDisplayType.PDB ||
                        displayType === GeometryDisplayType.OBJ)
                ) {
                    const message = makeMissingUrlErrorMessage(
                        key,
                        displayType
                    );
                    if (onError) {
                        onError(new FrontEndError(message, ErrorLevel.WARNING));
                    } else {
                        console.log(message);
                    }
                    displayType = GeometryDisplayType.SPHERE;
                }

                if (value.geometry.featureNames) {
                    console.warn(
                        `typeMapping[${key}].geometry.featureNames is no longer ` +
                            `read; use features: [{ key, name, unit, min, max }]. ` +
                            `Dropping it.`
                    );
                }
                geometry = {
                    ...omit(value.geometry, "featureNames"),
                    displayType,
                    url,
                    color: value.geometry.color || "",
                    features: value.geometry.features,
                    colormap: value.geometry.colormap,
                };
            } else {
                geometry = {
                    displayType: "SPHERE",
                    url: "",
                    color: "",
                };
            }
            return {
                ...value,
                geometry,
            } as AgentDisplayDataWithGeometry;
        }
    );
};

export const updateTrajectoryFileInfoFormat = (
    msg: TrajectoryFileInfoAny,
    onError?: (error: FrontEndError) => void
): TrajectoryFileInfo => {
    let output = {
        ...msg,
        typeMapping: sanitizeAgentMapGeometryData(msg.typeMapping, onError),
        version: LATEST_VERSION,
    };

    switch (msg.version) {
        case LATEST_VERSION:
            break;
        case 3:
            break;
        case 2:
            break;
        case 1: {
            const v1Data = msg as TrajectoryFileInfoV1;

            // Ex: 1.5e-9 -> [1.5, "nm"]
            const spatialUnitsArray = si.meter.convert(
                v1Data.spatialUnitFactorMeters
            );
            const spatialUnitsMagnitude = spatialUnitsArray[0];
            // The si-prefix library abbreviates "micro" as "mc", so swap it out with "µ"
            const spatialUnitsName = spatialUnitsArray[1].replace("mc", "µ");

            // Can't manipulate v1Data in place because TypeScript doesn't allow deleting of
            // non-optional keys
            output = {
                connId: v1Data.connId,
                msgType: v1Data.msgType,
                size: v1Data.size,
                spatialUnits: {
                    magnitude: spatialUnitsMagnitude,
                    name: spatialUnitsName,
                },
                timeUnits: {
                    magnitude: 1,
                    name: "s",
                },
                cameraDefault: DEFAULT_CAMERA_SPEC_PERSPECTIVE,
                timeStepSize: v1Data.timeStepSize,
                totalSteps: v1Data.totalSteps,
                typeMapping: output.typeMapping,
                version: LATEST_VERSION,
            };
            console.warn(
                "Using default camera settings since none were provided"
            );
            break;
        }
        default:
            throw new RangeError(VERSION_NUM_ERROR + msg.version);
    }

    return output as TrajectoryFileInfo;
};
