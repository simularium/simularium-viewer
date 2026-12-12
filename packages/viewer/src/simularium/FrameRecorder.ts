import {
    BufferTarget,
    EncodedPacket,
    EncodedVideoPacketSource,
    Mp4OutputFormat,
    Output,
} from "mediabunny";
import { DEFAULT_FRAME_RATE } from "../constants.js";

/**
 * Records frames to an MP4 file using the WebCodecs API.
 * Resulting file is passed to the front end implementation
 * for download/use, via the handleFile() callback.
 *
 *
 * Note that the VideoCodecs API is unavailable in some browsers, including Firefox,
 * as of 2/6/2024. Viewport will not call these methods on firefox.
 *
 */
export class FrameRecorder {
    private getCanvas: () => HTMLCanvasElement | null;
    private handleFile: (videoBlob: Blob) => void;
    private encoder: VideoEncoder | null;
    private output?: Output;
    private target?: BufferTarget;
    private videoSource?: EncodedVideoPacketSource;
    // Packets are written one after another. This resolves when the last one
    // handed to the output has been written.
    private pendingPackets: Promise<void>;
    // Settles when the recording that was last stopped has been written out.
    private finishing: Promise<void>;
    public isRecording: boolean;
    private frameIndex: number;
    public supportedBrowser: boolean;
    private frameRate: number;

    constructor(
        getCanvas: () => HTMLCanvasElement | null,
        handleFile: (videoBlob: Blob) => void
    ) {
        this.getCanvas = getCanvas;
        this.handleFile = handleFile;
        this.encoder = null;
        this.isRecording = false;
        this.frameIndex = 0;
        this.supportedBrowser = "VideoEncoder" in window;
        this.frameRate = DEFAULT_FRAME_RATE;
        this.pendingPackets = Promise.resolve();
        this.finishing = Promise.resolve();
    }

    private async setup(): Promise<void> {
        if (!this.supportedBrowser) {
            throw new Error("Browser does not support video recording");
        }
        const canvas = this.getCanvas();
        if (canvas) {
            const evenWidth = Math.ceil(canvas.width / 2) * 2;
            const evenHeight = Math.ceil(canvas.height / 2) * 2;
            try {
                // VideoEncoder sends chunks of frame data to the output.
                // Previously made one encoder in the constructor but
                // making a new one during setup() prevents a bug where
                // frames returned blank (stale canvas reference?)
                this.encoder = new VideoEncoder({
                    output: (chunk, meta) => {
                        // Chunks keep arriving while the encoder is flushed
                        // after stop(), and they belong in the file too.
                        const videoSource = this.videoSource;
                        if (videoSource) {
                            const packet =
                                EncodedPacket.fromEncodedChunk(chunk);
                            this.pendingPackets = this.pendingPackets.then(() =>
                                videoSource.add(packet, meta)
                            );
                        }
                    },
                    error: (error) => {
                        throw new Error("Encoder error: " + error);
                    },
                });
                const config: VideoEncoderConfig = {
                    // High profile, level 4. Could switch to lower level if latency seems to be an issue
                    // default bitrate mode "variable" is fine for our purposes, to value quality > file size
                    codec: "avc1.640028",
                    width: evenWidth,
                    height: evenHeight,
                    framerate: this.frameRate,
                    bitrate: 2.5e7, // 25 Mbps
                    latencyMode: "realtime",
                };
                const { supported, config: supportedConfig } =
                    await VideoEncoder.isConfigSupported(config);
                if (supported && supportedConfig) {
                    this.encoder.configure(config);
                } else {
                    throw new Error("Unsupported video encoder configuration");
                }
                // The output handles the conversion from encoded video data
                // to mp4. The frame size comes from the encoder.
                this.target = new BufferTarget();
                this.videoSource = new EncodedVideoPacketSource("avc");
                this.output = new Output({
                    format: new Mp4OutputFormat(),
                    target: this.target,
                });
                this.output.addVideoTrack(this.videoSource, {
                    frameRate: this.frameRate,
                });
                this.pendingPackets = Promise.resolve();
                await this.output.start();
                this.frameIndex = 0;
            } catch (error) {
                throw new Error("Error setting up video encoder: " + error);
            }
        }
    }

    public async start(): Promise<void> {
        if (!this.isRecording)
            try {
                // setup() replaces the encoder and the output, so let a
                // recording that is still being written out finish first.
                // Its errors are reported by stop().
                await this.finishing.catch(() => undefined);
                await this.setup();
                this.isRecording = true;
            } catch (e) {
                console.log("setup failed", e);
                return;
            }
    }

    public async stop(): Promise<void> {
        if (this.isRecording) {
            this.isRecording = false;
            this.finishing = this.onCompletedRecording();
            await this.finishing;
        }
    }

    public onFrame(): void {
        if (!this.isRecording) {
            return;
        }
        if (this.encoder) {
            if (this.encoder.encodeQueueSize > 2) {
                console.log("Dropping frame, too many frames in flight");
                return;
            }
            const canvas = this.getCanvas();
            if (canvas) {
                // Add a keyframe every second: https://en.wikipedia.org/wiki/Key_frame
                const keyFrame = this.frameIndex % this.frameRate === 0;
                const timestampMicroseconds =
                    (this.frameIndex / this.frameRate) * 1_000_000;
                const durationMicroseconds = 1_000_000 / this.frameRate;
                const newFrame = new VideoFrame(canvas, {
                    timestamp: timestampMicroseconds,
                    duration: durationMicroseconds,
                });
                this.encoder.encode(newFrame, {
                    keyFrame,
                });
                newFrame.close();
            }
            this.frameIndex += 1;
        }
    }

    private async onCompletedRecording(): Promise<void> {
        if (!this.encoder) {
            throw new Error("No encoder found to convert video");
        }
        await this.encoder.flush();
        if (!this.output || !this.target) {
            throw new Error("No output found to convert video.");
        }
        await this.pendingPackets;
        await this.output.finalize();
        const { buffer } = this.target;
        if (!buffer) {
            throw new Error("The video output is empty.");
        }
        this.videoSource = undefined;
        this.output = undefined;
        this.target = undefined;

        // Create a blob from the output and pass it to the front end.
        const videoBlob = new Blob([buffer], { type: "video/mp4" });
        this.handleFile(videoBlob);
    }
}

export default FrameRecorder;
