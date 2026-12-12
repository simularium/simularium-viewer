import {
    Color,
    DataTexture,
    FloatType,
    NearestFilter,
    OrthographicCamera,
    PerspectiveCamera,
    RGBAFormat,
    Vector2,
    Vector3,
    WebGLRenderer,
    WebGLRenderTarget,
} from "three";

import RenderToBuffer from "./RenderToBuffer.js";
import { RGB_COMPOSITE_LEVELS, RGB_COMPOSITE_SENTINEL } from "../Colormaps.js";

class CompositePass {
    public pass: RenderToBuffer;

    public constructor(bgHCLoffset?: { x: number; y: number; z: number }) {
        this.pass = new RenderToBuffer({
            uniforms: {
                colorTex: { value: null },
                ssaoTex1: { value: null },
                // colors indexed by particle type id
                colorsBuffer: { value: null },
                // gNormal and gPos textures, used for per-instance feature/lutRow
                normalTex: { value: null },
                posTex: { value: null },
                // colormap LUT atlas (rows of 256 RGBA entries)
                colormapAtlas: { value: null },
                // (atlas width = 256, atlas rows = N). 0 rows => no colormaps active.
                colormapAtlasSize: { value: new Vector2(0, 0) },
                // 1 when any type is colored by its features (LUT or RGB composite)
                featureOverridesActive: { value: 0 },
                backgroundColor: { value: new Color(1, 1, 1) },
                bgHCLoffset: bgHCLoffset
                    ? {
                          value: new Vector3(
                              bgHCLoffset.x,
                              bgHCLoffset.y,
                              bgHCLoffset.z
                          ),
                      }
                    : { value: new Vector3(1.0, 0.0, 0.2) },
                zNear: { value: 0.1 },
                zFar: { value: 1000 },
                atomicBeginDistance: { value: 75 },
                chainBeginDistance: { value: 150 },
                followedInstance: { value: -1 },
            },
            fragmentShader: `
            in vec2 vUv;

            uniform sampler2D colorTex;
            uniform sampler2D ssaoTex1;

            uniform sampler2D colorsBuffer;
            uniform sampler2D normalTex;
            uniform sampler2D posTex;
            uniform sampler2D colormapAtlas;
            uniform vec2 colormapAtlasSize; // (width, rows)
            uniform float featureOverridesActive;
            const float RGB_COMPOSITE_SENTINEL = ${RGB_COMPOSITE_SENTINEL}.0;
            const float RGB_COMPOSITE_LEVELS = ${RGB_COMPOSITE_LEVELS}.0;

            uniform float zNear;
            uniform float zFar;
            uniform vec3 backgroundColor;
            uniform vec3 bgHCLoffset;

            // a single instance to get a special highlight
            uniform float followedInstance;

            uniform float atomicBeginDistance; // = 100.0;
            uniform float chainBeginDistance; // = 150.0;

            const float HCLgamma_ = 3.0;
            const float HCLy0_ = 100.0;
            const float HCLmaxL_ = 0.530454533953517;

            vec3 hcl2rgb(in vec3 HCL)
            {
              vec3 RGB = vec3(0.0, 0.0, 0.0);
              if (HCL.z != 0.0) {
                float H = HCL.x;
                float C = HCL.y;
                float L = HCL.z * HCLmaxL_;
                float Q = exp((1.0 - C / (2.0 * L)) * (HCLgamma_ / HCLy0_));
                float U = (2.0 * L - C) / (2.0 * Q - 1.0);
                float V = C / Q;
                float T = tan((H + min(fract(2.0 * H) / 4.0, fract(-2.0 * H) / 8.0)) * 6.283185307);
                H *= 6.0;
                if (H <= 1.0) {
                  RGB.r = 1.0;
                  RGB.g = T / (1.0 + T);
                }
                else if (H <= 2.0) {
                  RGB.r = (1.0 + T) / T;
                  RGB.g = 1.0;
                }
                else if (H <= 3.0) {
                  RGB.g = 1.0;
                  RGB.b = 1.0 + T;
                }
                else if (H <= 4.0) {
                  RGB.g = 1.0 / (1.0 + T);
                  RGB.b = 1.0;
                }
                else if (H <= 5.0) {
                  RGB.r = -1.0 / T;
                  RGB.b = 1.0;
                }
                else {
                  RGB.r = 1.0;
                  RGB.b = -T;
                }
                return RGB * V + U;
              }
              return RGB;
            }

            vec3 rgb2hcl(in vec3 RGB) {
              vec3 HCL = vec3(0.0, 0.0, 0.0);
              float H = 0.0;
              float U, V;
              U = -min(RGB.r, min(RGB.g, RGB.b));
              V = max(RGB.r, max(RGB.g, RGB.b));
              float Q = HCLgamma_ / HCLy0_;
              HCL.y = V + U;
              if (HCL.y != 0.0)
              {
                H = atan(RGB.g - RGB.b, RGB.r - RGB.g) / 3.14159265;
                Q *= -U / V;
              }
              Q = exp(Q);
              HCL.x = fract(H / 2.0 - min(fract(H), fract(-H)) / 6.0);
              HCL.y *= Q;
              HCL.z = mix(U, V, Q) / (HCLmaxL_ * 2.0);
              return HCL;
            }

            float LinearEyeDepth(float z_b)
            {
                float z_n = 2.0 * z_b - 1.0;
                float z_e = 2.0 * zNear * zFar / (zFar + zNear - z_n * (zFar - zNear));
                return z_e;
            }

            void main(void)
            {
                vec2 texCoords = vUv;
                // contains IDs.  index into data buffer.
                // typeId, instanceId, viewZ
                vec4 col0 = texture(colorTex, texCoords);
                // check for uninitialized (set to clear value which was negative to indicate nothing drawn here to colorize)
                if (col0.w < 0.0) {
                    discard;
                }
                float occ1 = texture(ssaoTex1, texCoords).r;

                float instanceId = (col0.y);

                if(instanceId < 0.0)
                    discard;

                // Subtracting 1 because we added 1 before setting this, to account for id 0 being highlighted.
                // rounding because on some platforms (at least one nvidia+windows) int(abs(...)) is returning values that fluctuate
                int agentColorIndex = int(round(abs(col0.x))-1.0);
                // future: can use this value to do other rendering
                //float highlighted = (sign(col0.x) + 1.0) * 0.5;

                ivec2 ncols = textureSize(colorsBuffer, 0);
                vec4 col = texelFetch(colorsBuffer, ivec2(agentColorIndex % ncols.x, 0), 0);

                // Per-instance feature coloring. gPos.w encodes the mode:
                // 1.0 solid, row + 2.0 for a colormap LUT row, or
                // RGB_COMPOSITE_SENTINEL for three features packed into
                // gNormal.w. Both reads stay inside the branch: a scene with
                // no feature coloring touches neither texture, and a solid
                // pixel in a colored scene reads only posTex.
                if (featureOverridesActive > 0.5) {
                    float modeEncoded = texture(posTex, texCoords).w;
                    if (modeEncoded >= RGB_COMPOSITE_SENTINEL - 0.5) {
                        // packRgbComposite: r * 16384 + g * 128 + b, 7 bits each.
                        int packed = int(floor(texture(normalTex, texCoords).w + 0.5));
                        int r = packed >> 14;
                        int g = (packed >> 7) & 127;
                        int b = packed & 127;
                        col = vec4(vec3(float(r), float(g), float(b)) / RGB_COMPOSITE_LEVELS, 1.0);
                    } else if (modeEncoded >= 1.5 && colormapAtlasSize.y > 0.0) {
                        int lutRow = int(modeEncoded - 2.0 + 0.5);
                        float rawFeature = texture(normalTex, texCoords).w;
                        // Column 0 of every row is reserved for "not
                        // applicable" and holds the nanColor; the ramp starts
                        // at column 1. A negative feature value is the
                        // sentinel for it, so a real value at the bottom of
                        // its range cannot be mistaken for NaN.
                        int u = 0;
                        if (rawFeature >= 0.0) {
                            float featureValue = clamp(rawFeature, 0.0, 1.0);
                            // Snap to the nearest LUT texel column. texelFetch
                            // + a NearestFilter texture avoids
                            // float-linear-filter portability issues.
                            u = 1 + int(floor(featureValue * (colormapAtlasSize.x - 2.0) + 0.5));
                        }
                        col = texelFetch(colormapAtlas, ivec2(u, lutRow), 0);
                    }
                }

                float eyeDepth = -col0.z;

                // atomColor is the "true" color
                vec3 atomColor = col.xyz;

                //inital Hue-Chroma-Luminance

                // atom color in HCL
                vec3 hcl = rgb2hcl(col.xyz * occ1);
                float h = hcl.r;
                float c = hcl.g;
                float l = hcl.b;

                // background color as HCL
                vec3 bghcl = rgb2hcl(backgroundColor);
                // per-pixel BG is related to atom color
                bghcl = mix(bghcl, hcl, bgHCLoffset);
                h = bghcl.r;
                c = bghcl.g;
                l = bghcl.b;

                // distance ranges:
                // 0---near-----atomBeginDistance------chainBeginDistance------far

                // anything farther than chainBeginDistance will get the bg color

                // chainBeginDistance should be > atomicBeginDistance
                if(eyeDepth < chainBeginDistance)
                {
                    float cc = max(eyeDepth - atomicBeginDistance, 0.0);
                    float dd = chainBeginDistance - atomicBeginDistance;
                    // t is 0.0 at atomicBeginDistance, 1.0 at chainBeginDistance
                    // interpolate from hcl at near atomBeginDistance,
                    // to bghcl at far chainBeginDistance.
                    // beyond chainBeginDistance, color will be bghcl
                    float t = cc/dd;
                    t = clamp(t, 0.0, 1.0);
                    l = mix(hcl.z, bghcl.z, t);
                    c = mix(hcl.y, bghcl.y, t);
                    h = mix(hcl.x, bghcl.x, t);
                }

                // h,c,l now contains current color.

                vec3 color;
                color = hcl2rgb(vec3(h, c, l));

                color = clamp(color, vec3(0.0,0.0,0.0), vec3(1.0,1.0,1.0));

                // The following code does nothing because of the clamping
                // nothing will be interpolated and we end up with color
                // being the atom color.
                // if(eyeDepth < atomicBeginDistance)
                // {
                //     // small t = near, large t = far(close to atomBeginDistance)
                //     float t = (eyeDepth/atomicBeginDistance);
                //     t = clamp(t, 0.0, 1.0);
                //     // inside of atomicBeginDistance:
                //     // near is atomColor, far is color.xyz
                //     // linear RGB interp? not HCL?
                //     color.xyz = mix(atomColor, color.xyz, t);
                //     //color.xyz = atomColor;
                //     //color.xyz = vec3(0.0, 1.0, 0.0);
                // }
                //gl_FragColor = vec4(occ,occ,occ,1.0);
                gl_FragColor = vec4( color.xyz , 1.0);
            }
            `,
        });
    }

    // colorsData is a Float32Array of rgba
    public updateColors(
        numColors: number,
        colorsData: Float32Array<ArrayBuffer>
    ): void {
        const uniform = this.pass.material.uniforms.colorsBuffer;
        // three.js does not free a texture's GPU memory until dispose() is
        // called, so hold on to the outgoing one and release it after the
        // replacement is in place.
        const previous: DataTexture | null = uniform.value;
        const texture = new DataTexture(
            colorsData,
            numColors,
            1,
            RGBAFormat,
            FloatType
        );
        texture.needsUpdate = true;
        uniform.value = texture;
        previous?.dispose();
    }

    /**
     * Update the colormap LUT atlas. Each row is `lutWidth` RGBA entries.
     * Pass `lutAtlasRows = 0` to disable colormap sampling.
     */
    public updateColormapAtlas(
        lutWidth: number,
        lutAtlasRows: number,
        atlasData: Float32Array
    ): void {
        const oldTex = this.pass.material.uniforms.colormapAtlas
            .value as DataTexture | null;
        if (lutAtlasRows === 0) {
            this.pass.material.uniforms.colormapAtlas.value = null;
            this.pass.material.uniforms.colormapAtlasSize.value.set(0, 0);
            if (oldTex) oldTex.dispose();
            return;
        }
        const tex = new DataTexture(
            atlasData,
            lutWidth,
            lutAtlasRows,
            RGBAFormat,
            FloatType
        );
        // Float textures don't support linear filtering on all platforms.
        // The shader does explicit per-texel `texelFetch`, so nearest is fine.
        tex.minFilter = NearestFilter;
        tex.magFilter = NearestFilter;
        tex.generateMipmaps = false;
        tex.needsUpdate = true;
        this.pass.material.uniforms.colormapAtlas.value = tex;
        this.pass.material.uniforms.colormapAtlasSize.value.set(
            lutWidth,
            lutAtlasRows
        );
        if (oldTex) oldTex.dispose();
    }

    /** Gate for the per-pixel feature-color branch in the fragment shader. */
    public setFeatureOverridesActive(active: boolean): void {
        this.pass.material.uniforms.featureOverridesActive.value = active
            ? 1
            : 0;
    }

    public setBgHueOffset(value: number): void {
        this.pass.material.uniforms.bgHCLoffset.value.x = value;
    }
    public setBgChromaOffset(value: number): void {
        this.pass.material.uniforms.bgHCLoffset.value.y = value;
    }
    public setBgLuminanceOffset(value: number): void {
        this.pass.material.uniforms.bgHCLoffset.value.z = value;
    }

    public setBackgroundColor(color: Color): void {
        this.pass.material.uniforms.backgroundColor.value = color;
    }

    public setFollowedInstance(instance: number): void {
        this.pass.material.uniforms.followedInstance.value = instance;
    }

    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    public resize(x: number, y: number): void {
        /* do nothing */
    }

    public render(
        renderer: WebGLRenderer,
        camera: PerspectiveCamera | OrthographicCamera,
        target: WebGLRenderTarget,
        ssaoBuffer1: WebGLRenderTarget,
        ssaoBuffer2: WebGLRenderTarget,
        colorBuffer: WebGLTexture,
        normalBuffer?: WebGLTexture,
        posBuffer?: WebGLTexture
    ): void {
        this.pass.material.uniforms.zNear.value = camera.near;
        this.pass.material.uniforms.zFar.value = camera.far;

        this.pass.material.uniforms.colorTex.value = colorBuffer;
        this.pass.material.uniforms.ssaoTex1.value = ssaoBuffer1.texture;
        if (normalBuffer) {
            this.pass.material.uniforms.normalTex.value = normalBuffer;
        }
        if (posBuffer) {
            this.pass.material.uniforms.posTex.value = posBuffer;
        }

        // const c = renderer.getClearColor().clone();
        // const a = renderer.getClearAlpha();
        // renderer.setClearColor(
        //     new THREE.Color(0.121569, 0.13333, 0.17647),
        //     1.0
        // );

        this.pass.render(renderer, target);

        // renderer.setClearColor(c, a);
    }
}

export default CompositePass;
