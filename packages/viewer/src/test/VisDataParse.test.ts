import { NetMessageEnum } from "../simularium/index.js";
import { parseVisDataMessage } from "../simularium/VisDataParse.js";
import { VisDataMessage } from "../simularium/types.js";
import { getAgentDataFromBuffer, getNextAgentOffset } from "../util.js";
import { AGENT_HEADER_SIZE } from "../constants.js";

/**
 * JSON has no NaN literal, so a trajectory writes "not applicable" feature
 * values as null. VisDataFrame.data is typed number[] because that is what
 * every other slot holds, so the fixtures below cast at the boundary.
 */
const makeMessage = (data: (number | null)[]): VisDataMessage => ({
    msgType: NetMessageEnum.ID_VIS_DATA_ARRIVE,
    bundleStart: 0,
    bundleSize: 1,
    bundleData: [
        {
            frameNumber: 0,
            time: 0,
            data: data as number[],
        },
    ],
    fileName: "",
});

// visType, instanceId, type, x, y, z, xrot, yrot, zrot, cr, nSubPoints
const AGENT_FIELDS = [1000, 0, 7, 1, 2, 3, 0, 0, 0, 1, 0];
// a second agent with 3 subpoints and one feature
const AGENT_WITH_SUBPOINTS = [
    1001, 1, 8, 4, 5, 6, 0, 0, 0, 2, 3, 60, 61, 62, 1, 9.5,
];

describe("VisDataParse", () => {
    describe("feature values", () => {
        test("it stores a null feature as NaN, not 0", () => {
            const frame = parseVisDataMessage(
                makeMessage([...AGENT_FIELDS, 2, 1.5, null]),
                true
            );

            const view = new Float32Array(frame.data);
            const agent = getAgentDataFromBuffer(view, AGENT_HEADER_SIZE);
            expect(agent.features).toHaveLength(2);
            expect(agent.features[0]).toBe(1.5);
            expect(agent.features[1]).toBeNaN();
        });

        test("it keeps a real zero distinct from a null", () => {
            const frame = parseVisDataMessage(
                makeMessage([...AGENT_FIELDS, 2, 0, null]),
                true
            );

            const view = new Float32Array(frame.data);
            const agent = getAgentDataFromBuffer(view, AGENT_HEADER_SIZE);
            expect(agent.features[0]).toBe(0);
            expect(agent.features[1]).toBeNaN();
        });

        test("a NaN feature does not disturb the walk to the next agent", () => {
            const frame = parseVisDataMessage(
                makeMessage([
                    ...AGENT_FIELDS,
                    2,
                    null,
                    null,
                    ...AGENT_WITH_SUBPOINTS,
                ]),
                true
            );

            expect(frame.agentCount).toBe(2);
            const view = new Float32Array(frame.data);
            const nextOffset = getNextAgentOffset(view, AGENT_HEADER_SIZE);
            const second = getAgentDataFromBuffer(view, nextOffset);
            expect(second).toMatchObject({
                visType: 1001,
                subpoints: [60, 61, 62],
                features: [9.5],
            });
            expect(getNextAgentOffset(view, nextOffset)).toBe(view.length);
        });

        test("a pre-v4 message gets an empty feature list per agent", () => {
            const frame = parseVisDataMessage(makeMessage([...AGENT_FIELDS]));

            const view = new Float32Array(frame.data);
            const agent = getAgentDataFromBuffer(view, AGENT_HEADER_SIZE);
            expect(agent.features).toEqual([]);
            expect(getNextAgentOffset(view, AGENT_HEADER_SIZE)).toBe(
                view.length
            );
        });
    });
});
