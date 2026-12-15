/**
 * The page's background: the theme gradient and the dotted layer. `themeSource` marks the root layout's copy as the
 * element the section themes are tweened on (src/motion/theme.ts); the loaders draw their own copies, which read the
 * theme like any other reader.
 */
export default function Background({ themeSource = false }: { themeSource?: boolean }) {
  return (
    <>
      <div
        data-both-versions
        data-theme-source={themeSource || undefined}
        className="base-background base-background1 fixed left-0 top-0 -z-10 h-screen w-screen"
      />
      <div data-both-versions className="base-background base-background2 fixed left-0 top-0 -z-10 h-screen w-screen" />
    </>
  );
}
