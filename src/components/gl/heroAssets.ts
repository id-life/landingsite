import { useLoader } from '@react-three/fiber';
import { useSetAtom } from 'jotai';
import { type PropsWithChildren, useEffect, useState } from 'react';
import { peek } from 'suspend-react';
import * as THREE from 'three';
import { GLTF, GLTFLoader, MeshoptDecoder, SVGLoader } from 'three-stdlib';
import { heroReadyAtom, heroTimedOutAtom } from '@/atoms/loading';
import { jotaiStore } from '@/atoms/store';
import { heroSceneFailedAtom, markHeroSceneFailed } from '@/hooks/useExperienceMode';
import { reportAssetFailed } from '@/lib/analytics/experience';
import { HERO_CN_SVG_URLS, HERO_MODEL_URL, HERO_SVG_URLS } from './heroAssetUrls';

/**
 * The first screen's own assets (the dragon model and the two initial SVGs) load through this
 * manager, and only through it, so the loader overlay can follow the hero alone. Everything else
 * (the Digital Twin, the Connect jellyfish) stays on THREE.DefaultLoadingManager and can never hold
 * the first screen back.
 */
export const heroLoadingManager = new THREE.LoadingManager();

/**
 * What the hero model's loader itself saw when a load failed (diagnostics only: nothing here changes how the model
 * loads or what happens after a failure). 'fetch': the loader never had a body (the request failed or was answered
 * with an error status); 'parse': it was handed `received` bytes and could not make a model of them. `declared` is
 * the length a binary glTF states in its own header, so a file cut short is told from a file that is whole but wrong.
 */
export type HeroModelFailure = {
  stage: 'fetch' | 'parse';
  /** The class of the error thrown. Never its message: that can quote the address or what was sent in the file's place. */
  name?: string;
  /** The HTTP status, where the error carries the response (three's HttpError). */
  status?: number;
  received?: number;
  declared?: number;
};

let heroModelFailure: HeroModelFailure | null = null;
// Preloading can fail before the loader's effects subscribe. Record failures from the first request on both
// decks. The poster takes over and the loader observes the failed scene even if it mounts later.
heroLoadingManager.onError = (url) => {
  reportAssetFailed(url, heroModelFailure);
  markHeroSceneFailed();
};

/** The length a binary glTF declares for itself (bytes 8 to 11 after the "glTF" magic), if these bytes are one. */
function declaredGlbLength(data: ArrayBuffer) {
  if (data.byteLength < 12) return undefined;
  const view = new DataView(data);
  return view.getUint32(0, true) === 0x46546c67 ? view.getUint32(8, true) : undefined;
}

// R3F keeps one loader instance per loader class, so the hero gets classes of its own: setting a
// manager on the shared GLTFLoader would also move the twin and jellyfish onto it.
class HeroGLTFLoader extends GLTFLoader {
  /** The body handed to parse() by the load under way, if it got that far. */
  private body: { received: number; declared?: number } | null = null;

  constructor() {
    super(heroLoadingManager);
  }

  // The loader reports a failure to its manager by URL alone (heroLoadingManager.onError); the error itself comes
  // here first, so it is kept for that report.
  load(
    url: string,
    onLoad: (gltf: GLTF) => void,
    onProgress?: (event: ProgressEvent) => void,
    onError?: (event: ErrorEvent) => void,
  ) {
    this.body = null;
    super.load(url, onLoad, onProgress, (error: unknown) => {
      const thrown = error as { name?: unknown; response?: { status?: unknown } } | null;
      const status = thrown?.response?.status;
      heroModelFailure = {
        stage: this.body ? 'parse' : 'fetch',
        name: typeof thrown?.name === 'string' ? thrown.name : undefined,
        status: typeof status === 'number' ? status : undefined,
        ...this.body,
      };
      // As the loader itself does without a callback.
      if (onError) onError(error as ErrorEvent);
      else console.error(error);
    });
  }

  parse(data: ArrayBuffer | string, path: string, onLoad: (gltf: GLTF) => void, onError?: (event: ErrorEvent) => void) {
    this.body =
      typeof data === 'string' ? { received: data.length } : { received: data.byteLength, declared: declaredGlbLength(data) };
    return super.parse(data, path, onLoad, onError);
  }
}

/** A vector image, decoded and ready to draw at any size, with its viewBox aspect ratio. */
export type SvgImage = { image: HTMLImageElement; aspect: number };

/**
 * Loads an SVG as an image to rasterise at any resolution (VIS-03), with its viewBox aspect ratio (an SVG image
 * without width and height has no reliable natural size). A fetch through three's FileLoader, like SVGLoader's, so
 * both trees share one preloaded response.
 */
class SvgImageLoader extends THREE.Loader<SvgImage> {
  load(
    url: string,
    onLoad: (svg: SvgImage) => void,
    onProgress?: (event: ProgressEvent) => void,
    onError?: (e: unknown) => void,
  ) {
    const files = new THREE.FileLoader(this.manager);
    files.setResponseType('text');
    files.load(
      url,
      (text) => {
        const box =
          /viewBox="([^"]+)"/
            .exec(String(text))?.[1]
            .split(/[\s,]+/)
            .map(Number) ?? [];
        const aspect = box[2] > 0 && box[3] > 0 ? box[2] / box[3] : 1;
        const image = new Image();
        image.onload = () => onLoad({ image, aspect });
        image.onerror = (event) => {
          onError?.(event);
          this.manager.itemError(url);
        };
        image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(String(text))}`;
      },
      onProgress,
      onError,
    );
  }
}

class HeroSvgImageLoader extends SvgImageLoader {
  constructor() {
    super(heroLoadingManager);
  }
}

// R3F caches by loader type and URL. Preload, the readiness gate and both consumers must use the same
// class. Keep the optional Chinese lockup on the default manager so it cannot fail the initial scene.
class HeroPhoneSvgLoader extends SVGLoader {
  constructor() {
    super(heroLoadingManager);
  }
}

export function usePhoneSvg(url: string) {
  return useLoader(HERO_SVG_URLS.some((svg) => svg === url) ? HeroPhoneSvgLoader : SVGLoader, url);
}

/**
 * The Chinese wordmark and tagline (the language swap on a click, as on the original site), loaded off the hero's
 * manager and after it: they never hold the loader. Resolves to [wordmark, tagline].
 */
let cnImages: Promise<SvgImage[]> | null = null;
export function loadHeroCnSvgImages(): Promise<SvgImage[]> {
  cnImages ??= Promise.all(HERO_CN_SVG_URLS.map((url) => new SvgImageLoader().loadAsync(url))).catch((error: unknown) => {
    cnImages = null;
    throw error;
  });
  return cnImages;
}

// The hero model is Meshopt-compressed (scripts/encode-hero-model.mjs): its decoder ships inside
// three-stdlib, so the first screen fetches no Draco decoder.
const heroGLTFExtensions = (loader: GLTFLoader) => {
  loader.setMeshoptDecoder(typeof MeshoptDecoder === 'function' ? MeshoptDecoder() : MeshoptDecoder);
};

/** The dragon model (same result shape as drei's useGLTF: nodes and materials included). */
export function useHeroGLTF() {
  return useLoader(HeroGLTFLoader, HERO_MODEL_URL, heroGLTFExtensions) as GLTF & {
    nodes: Record<string, THREE.Object3D>;
  };
}

/**
 * Rendered last inside the hero's Suspense boundary: it commits only once every hero asset has
 * loaded and parsed, and flags the hero ready on the next frame, when the scene has been drawn.
 */
export function HeroReady() {
  const setHeroReady = useSetAtom(heroReadyAtom);
  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      setHeroReady(true);
      jotaiStore.set(heroTimedOutAtom, false);
    });
    return () => {
      cancelAnimationFrame(frame);
      setHeroReady(false);
    };
  }, [setHeroReady]);
  return null;
}

/** Both heroes are the dragon and the two wordmark SVGs: rasterised on desktop, merged meshes on the phone. */
type HeroVariant = 'desktop' | 'phone';

/**
 * Starts loading and parsing the hero's resources into R3F's loader cache (a no-op once started). The 3D wrappers
 * call it when they render, so parsing overlaps the canvas setup instead of waiting for the gate below to mount.
 */
export function preloadHeroAssets(variant: HeroVariant) {
  useLoader.preload(HeroGLTFLoader, HERO_MODEL_URL, heroGLTFExtensions);
  if (variant === 'desktop') useLoader.preload(HeroSvgImageLoader, HERO_SVG_URLS as unknown as string[]);
  else for (const url of HERO_SVG_URLS) useLoader.preload(HeroPhoneSvgLoader, url);
}

// Keys under which R3F's useLoader caches each resource (suspend-react, keyed by loader class and URLs).
const heroCacheKeys = (variant: HeroVariant): unknown[][] => [
  [HeroGLTFLoader, HERO_MODEL_URL],
  ...(variant === 'desktop' ? [[HeroSvgImageLoader, ...HERO_SVG_URLS]] : HERO_SVG_URLS.map((url) => [HeroPhoneSvgLoader, url])),
];
const heroAssetsCached = (variant: HeroVariant) => heroCacheKeys(variant).every((keys) => peek(keys) !== undefined);

/**
 * Renders the hero only once all of its resources are parsed and cached, so the hero never suspends. React 19
 * commits a Suspense boundary that resolves within 300 ms of showing its fallback no earlier than those 300 ms
 * (FALLBACK_THROTTLE_MS); the hero suspended on assets that were already downloaded and resolved about 25 ms later,
 * so every first screen waited about 275 ms longer than on React 18. If a load fails, the loader's fail-open path
 * (heroLoadingManager.onError, 15 s timeout) still reveals the page.
 */
export function HeroAssetsGate({ variant, children }: PropsWithChildren<{ variant: HeroVariant }>) {
  const [cached, setCached] = useState(() => heroAssetsCached(variant));
  useEffect(() => {
    if (cached) return;
    preloadHeroAssets(variant);
    let frame = 0;
    const check = () => {
      // A hero file that failed never reaches the cache: stop polling (the poster stands in, ENG-02).
      if (jotaiStore.get(heroSceneFailedAtom)) return;
      if (heroAssetsCached(variant)) setCached(true);
      else frame = requestAnimationFrame(check);
    };
    frame = requestAnimationFrame(check);
    return () => cancelAnimationFrame(frame);
  }, [cached, variant]);
  return cached ? children : null;
}

/** The wordmark and tagline SVGs as drawable images (useLogoTextures rasterises them). */
export function useHeroSvgImages() {
  return useLoader(HeroSvgImageLoader, HERO_SVG_URLS as unknown as string[]) as SvgImage[];
}
