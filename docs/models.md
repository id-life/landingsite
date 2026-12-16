# 3D models (PERF-14)

Every file under `public/models` comes out of `scripts/optimize-models.mjs` with a content-hashed name, so it can be
served immutable for a year (`vercel.json`); the code finds it through `src/components/gl/models-manifest.json`.
Re-run the script (its header has the command) whenever a source model changes; the sources are the pre-pipeline
originals in git history (`git show 3be6cc3:public/models/<name>`). `ONLY=hero` (or any comma-separated manifest keys)
rebuilds just those entries and keeps the others' files and manifest lines, so only their sources are needed. Full
`gltf-transform inspect` reports: `docs/models/inspect-*.md`. Sizes: kB = 1,000 bytes, KiB = 1,024 bytes; GPU memory
is `gltf-transform inspect`'s gpuSize (RGBA8 with mipmaps).

| Model                                     | Original                                  | First pass            | Now (second pass)                                         |
| ----------------------------------------- | ----------------------------------------- | --------------------- | --------------------------------------------------------- |
| twin (Digital Twin avatar, `test-v3.glb`) | 5,214 kB, 1,403 morph targets, 161 MB GPU | 2,170 kB, 30.1 MB GPU | **1,529,580 B (1,494 KiB), 0 morph targets, 36.7 MB GPU** |
| jellyfish (Connect, `animal2_v2.glb`)     | 2,823 kB, Draco, 57 MB GPU                | 1,676 kB, 14.0 MB GPU | **775,528 B (757 KiB), 14.0 MB GPU**                      |
| hero (dragon, `logo_v2.glb`)              | 90 kB, Meshopt                            | same bytes            | **47,928 B (47 KiB; 32.0 KiB Brotli, was 70.1)**          |
| twin environment (`neutral.hdr`)          | 772 kB from resources.id.life, 1024x512   |                       | **131,121 B, 256x128, served with the models**            |

## What the pipeline does

Twin and jellyfish: Meshopt with the FILTER method (no Draco), KHR_mesh_quantization, textures as AVIF
(EXT_texture_avif). The hero is described in its own section below.

1. **Animation.** Drops channels that hold a node at its rest value (twin 406, jellyfish 854) and the samplers no
   channel uses (twin 406, jellyfish 854; most of the JSON chunk). Rotation tracks keep every second key where the
   dropped key is reproduced within 1 degree (slerp), and the thinned channels share one time track. Resampling was
   tried and not kept: it wrote one time track per sampler.
2. **Geometry.** Tangents dropped where a material has no normal map (twin, 70 kB); all-white vertex colours dropped;
   float UVs inside [0, 1] stored as 16-bit; jellyfish positions, weights and UVs quantized (it shipped float).
   `prune` keeps every vertex attribute: the jellyfish's second and third UV sets are read by its shaders. Mesh and
   node names are kept (the Connect and anatomy code look them up), which is why gltfpack is not used.
3. **Textures.** Each texture becomes the smallest AVIF whose SSIM against a lossless resize is at least that of the
   WebP the first pass shipped (twin quality 85, jellyfish 80), found by bisection over AVIF quality 30 to 80.
   Twin sizes by material: hair and head skin 1024, eyes 512, body skin and clothes 512, eye occlusion, tear lines,
   corneas (including the transmission mask), nails and mouth 256. Jellyfish: colour and glow 1024, normal and
   roughness 512. KTX2 was not adopted: AVIF downloads less at equal SSIM and the GPU budget is met without it.
4. **Simplification: not used.** Every ratio tried on the jellyfish (0.9, 0.85, 0.75 of the triangles) visibly breaks
   or facets the thin tentacles.

The twin cornea keeps KHR_materials_transmission: the first pass replaced it with alpha 0.3, which clouded the irises
grey (a defect found in pass two by close-up renders) and, at lower alpha, darkens the sclera.

## The hero dragon

The hero is on the first screen's critical path, so its bytes count most. Its source (`logo_v2.glb`) was already
Meshopt; most of its 90 kB were float positions and UVs at full precision. `hero()` in the script:

- rounds the positions to a 1/512 grid of the model's units and keeps them float. KHR_mesh_quantization's integer
  positions would need a dequantization transform on the node, and DragonModel draws the logo mesh's geometry without
  its node. The largest move is 0.001 of a unit: half of what 14-bit quantization (the jellyfish's) allows on this
  62-unit model, and far below a pixel at either deck;
- drops the UVs. drei's MeshTransmissionMaterial samples no texture, and drei hands the presets' `anisotropy` to its
  blur, never to the material, so the glass shader reads no UV: WebGL reports only `position` and `normal` active in
  the dragon's program for all six looks, with the old model as with the new;
- keeps the compressed bytes of the indices and the 8-bit octahedral normals. It works on the GLB itself because glTF
  Transform's writer re-encodes normals through the octahedral filter, which moved 78 of the 5,009 normals by one step
  (up to 0.45 degrees).

Checked on a dev server by rendering the same frame (same clock time, ink and resolution) with the old and the new
geometry, for all six looks on both decks, idle and with pointer ink: 0.4 to 1.8 % of the canvas pixels differ, 65 to
87 % of those by one level of 255 and 94 to 98 % by at most 8. The larger ones (0.003 to 0.013 % of the canvas over
two runs, nearly all on the dragon's outline) are outline pixels whose sample point the edge crossed: the positions
move by a few hundredths of a pixel at most at the hero's size, and at 8x zoom the two outlines look the same. The
reduced-motion still frame gives the same figures. One frame of the idle motion changes 1 to 12 % of the pixels. The
same frame rendered twice is identical, as is the in-page parse of the new file and the model the page loads.

## Budgets

Plan: twin at most 1.5 MB (1,536 KiB) with no morph targets and at most 40 MB of GPU textures; jellyfish at most
700 kB (716,800 B); Meshopt, no Draco, hashed names. **Met, except the jellyfish: 775,528 B, 58,728 B over.** What is
left in it: rotation keyframes 123 kB, JSON 146 kB (438 nodes, 448 channels), geometry 293 kB (positions 76, weights
58, UVs 50, joints 47 (325 joints: cannot be 8-bit), indices 33, normals 30), inverse bind matrices 25 kB, textures
157 kB. The next cuts are each a visible trade: halving every rotation track regardless of error (up to 3.1 degrees,
about 718 KiB) or simplifying the mesh (0.75 of the triangles reaches 693 KiB with faceted tentacles).
