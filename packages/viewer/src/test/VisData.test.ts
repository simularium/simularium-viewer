import {
    VisData,
    VisDataMessage,
    NetMessageEnum,
    FrontEndError,
} from "../simularium/index.js";
import {
    calculateBufferSize,
    parseVisDataMessage,
} from "../simularium/VisDataParse.js";
import { AGENT_OBJECT_KEYS, CachedFrame } from "../simularium/types.js";
import {
    getAgentDataFromBuffer,
    getNextAgentOffset,
    nullCachedFrame,
} from "../util.js";
import { AGENT_HEADER_SIZE } from "../constants.js";

/**
 * Build one frame exactly as it sits in a binary file: the header is
 * [uint32 frameNumber, float32 time, uint32 agentCount] and the agent
 * records that follow are all float32.
 */
function makeBinaryFrame(
    frameNumber: number,
    time: number,
    agentCount: number,
    agentFloats: number[]
): ArrayBuffer {
    const buffer = new ArrayBuffer(
        (AGENT_HEADER_SIZE + agentFloats.length) * 4
    );
    const words = new Uint32Array(buffer);
    const floats = new Float32Array(buffer);
    words[0] = frameNumber;
    floats[1] = time;
    words[2] = agentCount;
    floats.set(agentFloats, AGENT_HEADER_SIZE);
    return buffer;
}

/**
 * Wrap a binary frame in the header a streamed data message carries:
 * [float32 msgType, float32 fileNameByteLength, fileName bytes..., frame...]
 */
function makeStreamedBinaryFrame(
    frame: ArrayBuffer,
    fileName = "test.simularium"
): ArrayBuffer {
    const fileNameBytes = new TextEncoder().encode(fileName);
    const headerFloats = 2 + Math.ceil(fileNameBytes.length / 4);
    const buffer = new ArrayBuffer(headerFloats * 4 + frame.byteLength);
    const floatView = new Float32Array(buffer);
    floatView[0] = NetMessageEnum.ID_VIS_DATA_ARRIVE;
    floatView[1] = fileNameBytes.length;
    new Uint8Array(buffer, 2 * 4, fileNameBytes.length).set(fileNameBytes);
    new Uint8Array(buffer, headerFloats * 4).set(new Uint8Array(frame));
    return buffer;
}

/** Walk a cached frame the way VisGeometry does, and return every agent. */
function walkAgents(frame: CachedFrame) {
    const view = new Float32Array(frame.data);
    const agents: ReturnType<typeof getAgentDataFromBuffer>[] = [];
    let offset = AGENT_HEADER_SIZE;
    while (offset < view.length) {
        agents.push(getAgentDataFromBuffer(view, offset));
        offset = getNextAgentOffset(view, offset);
    }
    return agents;
}

// Agent fields are visType, instanceId, type, x, y, z, xrot, yrot, zrot, cr,
// nSubPoints, followed by that many subpoints.
const agentNoSubPoints = [1000, 0, 7, 1, 2, 3, 0, 0, 0, 1, 0];
const agentThreeSubPoints = [1001, 1, 8, 4, 5, 6, 0, 0, 0, 2, 3, 60, 61, 62];

// Two agents as a pre-v4 source writes them, with no features section at all.
// The second agent has subpoints so the walk has to skip over them.
const legacyAgentFloats = [...agentNoSubPoints, ...agentThreeSubPoints];

// The same two agents from a v4 source, which writes nFeatures itself.
const featureAgentFloats = [
    ...agentNoSubPoints,
    2, // nFeatures
    0.5,
    1.5,
    ...agentThreeSubPoints,
    0, // nFeatures
];

function areArrayBuffersEqual(buffer1, buffer2) {
    if (buffer1.byteLength !== buffer2.byteLength) {
        return false;
    }
    const view1 = new Uint8Array(buffer1);
    const view2 = new Uint8Array(buffer2);
    for (let i = 0; i < view1.byteLength; i++) {
        if (view1[i] !== view2[i]) {
            return false;
        }
    }
    return true;
}

// Sample data of a single agent of type '7'
//  moving linearly from (0,0,0) to (5,5,5)
//  and rotating 0-90 degrees around the x axis
//  over 5 frames from time 0-20
const testData = [
    {
        fileName: "",
        msgType: 1,
        bundleSize: 1,
        bundleStart: 0,
        bundleData: [
            {
                frameNumber: 0,
                time: 0,
                data: [1000, 0, 7, 1, 1, 1, 0, 0, 0, 1, 0],
            },
        ],
    },
    {
        fileName: "",
        msgType: 1,
        bundleSize: 1,
        bundleStart: 1,
        bundleData: [
            {
                frameNumber: 1,
                time: 5,
                data: [1000, 0, 7, 2, 2, 2, 0, 22.5, 0, 1, 0],
            },
        ],
    },
    {
        fileName: "",
        msgType: 1,
        bundleSize: 1,
        bundleStart: 2,
        bundleData: [
            {
                frameNumber: 2,
                time: 10,
                data: [1000, 0, 7, 3, 3, 3, 0, 45, 0, 1, 0],
            },
        ],
    },
    {
        fileName: "",
        msgType: 1,
        bundleSize: 1,
        bundleStart: 3,
        bundleData: [
            {
                frameNumber: 3,
                time: 15,
                data: [1000, 0, 7, 4, 4, 4, 0, 67.5, 0, 1, 0],
            },
        ],
    },
    {
        fileName: "",
        msgType: 1,
        bundleSize: 1,
        bundleStart: 4,
        bundleData: [
            {
                frameNumber: 4,
                time: 20,
                data: [1000, 0, 7, 5, 5, 5, 0, 90, 0, 1, 0],
            },
        ],
    },
];

describe("VisData module", () => {
    describe("VisData parse", () => {
        test("it calculates the buffer size correctly for data with no subpoints", () => {
            const testData = [
                10, //"visType",
                15, //"instanceId",
                20, //"type",
                30, //"x",
                31, //"y",
                32, //"z",
                40, //"xrot",
                41, //"yrot",
                42, //"zrot",
                50, //"cr",
                0, //"nSubPoints",
            ];
            const HEADER_SIZE = 3; // frameNumber, time, agentCount
            const FRAME_DATA_SIZE = AGENT_OBJECT_KEYS.length;
            // +1 float per agent for the always-present nFeatures slot
            const expectedSize = (HEADER_SIZE + FRAME_DATA_SIZE + 1) * 4;
            const result = calculateBufferSize(testData);
            expect(result).toEqual(expectedSize);
        });
        test("it calculates the buffer size correctly for data with subpoints", () => {
            const testData = [
                10, //"visType",
                15, //"instanceId",
                20, //"type",
                30, //"x",
                31, //"y",
                32, //"z",
                40, //"xrot",
                41, //"yrot",
                42, //"zrot",
                50, //"cr",
                2, //"nSubPoints",
                60, //"subpoint-1",
                61, //"subpoint-2",
            ];
            const HEADER_SIZE = 3; // frameNumber, time, agentCount
            const FRAME_DATA_SIZE = AGENT_OBJECT_KEYS.length;
            const nSubpoints = testData[10];
            // +1 float per agent for the always-present nFeatures slot
            const expectedSize =
                (HEADER_SIZE + FRAME_DATA_SIZE + nSubpoints + 1) * 4;
            const result = calculateBufferSize(testData);
            expect(result).toEqual(expectedSize);
        });
        test("it returns a CachedFrame of header data and an array buffer", () => {
            const testData = [
                10, //"visType",
                15, //"instanceId",
                20, //"type",
                30, //"x",
                31, //"y",
                32, //"z",
                40, //"xrot",
                41, //"yrot",
                42, //"zrot",
                50, //"cr",
                3,
                60, //"subpoint-1",
                61, //"subpoint-2",
                62, //"subpoint-3",
            ];
            const buffer = new ArrayBuffer(calculateBufferSize(testData));
            const view = new Float32Array(buffer);
            view[0] = 0;
            view[1] = 0;
            view[2] = 1; // agent count
            view.set(testData, 3);
            const expectedFrame: CachedFrame = {
                data: buffer,
                frameNumber: 0,
                time: 0,
                agentCount: 1,
                size: calculateBufferSize(testData),
            };
            const visDataMsg: VisDataMessage = {
                msgType: NetMessageEnum.ID_VIS_DATA_ARRIVE,
                bundleData: [
                    {
                        data: testData,
                        frameNumber: 0,
                        time: 0,
                    },
                ],
                bundleSize: 1,
                bundleStart: 0,
                fileName: "",
            };
            const result = parseVisDataMessage(visDataMsg);
            expect(areArrayBuffersEqual(result.data, expectedFrame.data)).toBe(
                true
            );
            expect(result).toMatchObject(expectedFrame);
        });
        test("should throw error when there are too few subpoints", () => {
            const tooLong = [
                10, //"visType",
                15, //"instanceId",
                20, //"type",
                30, //"x",
                31, //"y",
                32, //"z",
                40, //"xrot",
                41, //"yrot",
                42, //"zrot",
                50, //"cr",
                4,
                60, //"subpoint-1",
                61, //"subpoint-2",
                62, //"subpoint-3",
            ];
            const visDataMsg: VisDataMessage = {
                msgType: NetMessageEnum.ID_VIS_DATA_ARRIVE,
                bundleData: [
                    {
                        data: tooLong,
                        frameNumber: 0,
                        time: 0,
                    },
                ],
                bundleSize: 1,
                bundleStart: 0,
                fileName: "",
            };
            expect(() => parseVisDataMessage(visDataMsg)).toThrow(
                FrontEndError
            );
        });
        test("currentFrame returns null frame when cache is empty", () => {
            const visData = new VisData();
            const emptyFrame = visData.currentFrameData;
            expect(emptyFrame).toEqual(nullCachedFrame());
        });
        test("can request frame from a cache size of 1", () => {
            const singleFrame: VisDataMessage = {
                msgType: 1,
                bundleSize: 1,
                bundleStart: 0,
                bundleData: [
                    {
                        frameNumber: 0,
                        time: 0,
                        data: [1000, 0, 7, 1, 1, 1, 0, 0, 0, 1, 0],
                    },
                ],
                fileName: "",
            };
            const expectedFrame: CachedFrame = {
                data: expect.any(ArrayBuffer),
                frameNumber: 0,
                time: 0,
                agentCount: 1,
                size: calculateBufferSize(singleFrame.bundleData[0].data),
            };
            const visData = new VisData();
            visData.parseAgentsFromNetData(singleFrame);

            const firstFrame = visData.currentFrameData;
            expect(firstFrame).toMatchObject(expectedFrame);
        });
        test("can find frames in cache by time", () => {
            const visData = new VisData();
            testData.forEach((frame) => {
                visData.parseAgentsFromNetData(frame);
            });

            const i = 0;
            while (!visData.atLatestFrame()) {
                expect(visData.hasLocalCacheForTime(i * 5)).toBe(true);
                visData.gotoNextFrame();
            }
        });
    });

    describe("streamed binary frames", () => {
        test("a pre-v4 frame gets an nFeatures slot so the walker reaches every agent", () => {
            const visData = new VisData();
            visData.hasFeatures = false;
            visData.parseAgentsFromNetData(
                makeStreamedBinaryFrame(
                    makeBinaryFrame(0, 0, 2, legacyAgentFloats)
                )
            );

            const frame = visData.currentFrameData;
            expect(frame.agentCount).toBe(2);

            const agents = walkAgents(frame);
            expect(agents).toHaveLength(2);
            expect(agents[0]).toMatchObject({
                visType: 1000,
                instanceId: 0,
                type: 7,
                nSubPoints: 0,
                subpoints: [],
                features: [],
            });
            expect(agents[1]).toMatchObject({
                visType: 1001,
                instanceId: 1,
                type: 8,
                nSubPoints: 3,
                subpoints: [60, 61, 62],
                features: [],
            });
        });

        test("a v4 frame is cached unchanged and keeps its feature values", () => {
            const visData = new VisData();
            visData.hasFeatures = true;
            const sourceFrame = makeBinaryFrame(0, 0, 2, featureAgentFloats);
            visData.parseAgentsFromNetData(
                makeStreamedBinaryFrame(sourceFrame)
            );

            const frame = visData.currentFrameData;
            expect(frame.agentCount).toBe(2);
            expect(new Uint8Array(frame.data)).toEqual(
                new Uint8Array(sourceFrame)
            );

            const agents = walkAgents(frame);
            expect(agents).toHaveLength(2);
            expect(agents[0].features).toEqual([0.5, 1.5]);
            expect(agents[1].features).toEqual([]);
        });
    });
});
