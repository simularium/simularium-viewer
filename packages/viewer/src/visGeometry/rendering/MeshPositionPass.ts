import { Texture, WebGLRenderer, WebGLRenderTarget } from "three";

import RenderToBuffer from "./RenderToBuffer.js";

/**
 * Copies the G-buffer position texture for readers outside this renderer,
 * with the fourth component reduced to "is there a mesh here".
 *
 * Inside the renderer that component carries the colormap row of the agent
 * (1 for a solid color, 2 and up for a colormap). vole-core's ray marcher
 * reads the same texel as a position with w = 1 and multiplies by it, so a
 * colormapped agent in front of or inside a volume would cut the volume at
 * the wrong depth. Background texels keep their negative value.
 */
class MeshPositionPass {
    public pass: RenderToBuffer;

    public constructor() {
        this.pass = new RenderToBuffer({
            uniforms: {
                positionTex: { value: null },
            },
            fragmentShader: `
            in vec2 vUv;

            uniform sampler2D positionTex;

            void main(void)
            {
                vec4 pos = texture(positionTex, vUv);
                gl_FragColor = vec4(pos.xyz, min(pos.w, 1.0));
            }
            `,
        });
    }

    public render(
        renderer: WebGLRenderer,
        target: WebGLRenderTarget,
        positionTexture: Texture
    ): void {
        this.pass.material.uniforms.positionTex.value = positionTexture;
        this.pass.render(renderer, target);
    }
}

export default MeshPositionPass;
