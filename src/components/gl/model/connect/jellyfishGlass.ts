import type * as THREE from 'three';

/**
 * The jellyfish's glass, with the arithmetic its samples repeat done once. The picture is the same to the pixel.
 *
 * MeshTransmissionMaterial looks through the glass `samples` times, once more for each of red, green and blue: twelve
 * times a pixel here, each with its own refraction, two matrix products and the same Fresnel term. Of all that only the
 * index of refraction and the thickness differ from one look to the next, so the rest is worked out before the loop,
 * already projected. Leaving the glass out took Connect from 39 to 58 fps on an iPhone 13 Pro Max (2026-12-25).
 *
 * Written for a glass that is smooth (roughness 0: the original's samples then share one normal), has no ripple
 * (distortion 0) and does not tint with depth (attenuationDistance infinite), as the jellyfish's is.
 */
const SAMPLES = /for \(float i = 0\.0; i < (\d+)\.0; i \+\+\) \{\s*vec3 sampleNorm[\s\S]*?transmission \/= \1\.0;/;
const RIPPLE = /if \(distortion > 0\.0\) \{\s*distortionNormal = [^;]*;\s*\}/;

const once = (samples: string) => `
        vec3 modelScale = vec3( length( modelMatrix[ 0 ].xyz ), length( modelMatrix[ 1 ].xyz ), length( modelMatrix[ 2 ].xyz ) );
        mat4 toClip = projectionMatrix * viewMatrix;
        vec4 clipPos = toClip * vec4( pos, 1.0 );
        vec4 clipView = toClip * vec4( - v * modelScale, 0.0 );
        vec3 glassNormal = normalize( n );
        vec4 clipNormal = toClip * vec4( glassNormal * modelScale, 0.0 );
        float facing = dot( glassNormal, - v );
        vec3 passes = ( 1.0 - EnvironmentBRDF( glassNormal, v, material.specularColor, material.specularF90, material.roughness ) ) * material.diffuseColor;
        for (float i = 0.0; i < ${samples}.0; i ++) {
          float progress = (i + randomCoords) / float(${samples});
          float depth = material.thickness + thickness_smear * progress;
          float aberration = chromaticAberration * progress;
          // refract(), for the three colours at once.
          vec3 eta = 1.0 / ( material.ior * vec3( 1.0, 1.0 + aberration, 1.0 + 2.0 * aberration ) );
          vec3 bend = eta * facing + sqrt( max( 1.0 - eta * eta * ( 1.0 - facing * facing ), 0.0 ) );
          vec3 r = ( clipPos + depth * ( eta.r * clipView - bend.r * clipNormal ) ).xyw;
          vec3 g = ( clipPos + depth * ( eta.g * clipView - bend.g * clipNormal ) ).xyw;
          vec3 b = ( clipPos + depth * ( eta.b * clipView - bend.b * clipNormal ) ).xyw;
          transmission += passes * vec3(
            texture2D( buffer, r.xy / r.z * 0.5 + 0.5 ).r,
            texture2D( buffer, g.xy / g.z * 0.5 + 0.5 ).g,
            texture2D( buffer, b.xy / b.z * 0.5 + 0.5 ).b
          );
        }
        transmission /= ${samples}.0;`;

/** Throws when the library's source is no longer the one this was written for (the unit test runs it on that). */
export function shareSampleMaths(shader: { fragmentShader: string }) {
  if (!SAMPLES.test(shader.fragmentShader) || !RIPPLE.test(shader.fragmentShader))
    throw new Error('jellyfishGlass: MeshTransmissionMaterial is not the source this was written for');
  shader.fragmentShader = shader.fragmentShader.replace(RIPPLE, '').replace(SAMPLES, (_, samples: string) => once(samples));
}

/** Has the material compile with it (before it is first drawn). */
export function computeSamplesOnce(material: THREE.Material) {
  const compile = material.onBeforeCompile;
  material.onBeforeCompile = (shader, renderer) => {
    compile.call(material, shader, renderer);
    shareSampleMaths(shader);
  };
  material.customProgramCacheKey = () => 'jellyfish-glass';
  material.needsUpdate = true;
}
