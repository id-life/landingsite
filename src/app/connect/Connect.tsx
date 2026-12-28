'use client';

import { isMobileFooterContactShowAtom } from '@/atoms/footer';
import { currentPageAtom, phoneSectionShownAtom } from '@/atoms/nav';
import { NAV } from '@/components/nav/nav';
import { useDeviceProfile } from '@/hooks/useDeviceProfile';
import { useExperienceMode } from '@/hooks/useExperienceMode';
import { captureException } from '@/lib/sentry-client';
import { retryImport } from '@/utils/retry-import';
import { clsx } from 'clsx';
import { useAtomValue, useSetAtom } from 'jotai';
import dynamic from 'next/dynamic';
import { useEffect } from 'react';
import { ErrorBoundary } from 'react-error-boundary';

// ConnectGL, in the canvas, normally brings in the copy, the contact controls and the jellyfish. Without a canvas their
// stand-in does (StaticConnect.tsx): its own chunk, which only a browser without WebGL ever asks for.
const StaticDesktopConnect = dynamic(
  () =>
    retryImport(() => import(/* webpackChunkName: "static-connect" */ './StaticConnect')).then(
      (mod) => mod.StaticDesktopConnect,
    ),
  { ssr: false },
);
const StaticPhoneConnect = dynamic(
  () =>
    retryImport(() => import(/* webpackChunkName: "static-connect" */ './StaticConnect')).then((mod) => mod.StaticPhoneConnect),
  { ssr: false },
);

// If even the static scene's chunk is unavailable, its timeline cannot reveal the separately mounted copy and
// contact controls. Show them for this section only. The deck still handles navigation and its scroll position.
function PlainConnect({ phone, shown }: { phone: boolean; shown: boolean }) {
  const desktopPage = useAtomValue(currentPageAtom);
  const setContactOpen = useSetAtom(isMobileFooterContactShowAtom);
  useEffect(() => {
    if (!phone || !shown) return;
    setContactOpen(true);
    return () => setContactOpen(false);
  }, [phone, shown, setContactOpen]);
  if (phone) return shown ? <style>{'#mobile-connect-content{visibility:visible;opacity:1}'}</style> : null;
  if (desktopPage.id !== NAV.connect_page.id) return null;
  return (
    <style>
      {`#fixed-connect,#fixed-connect .connect-title6 *,#fixed-connect .connect-title7 *{opacity:1}
        .page-footer-contact{bottom:0}.scroll-title{opacity:0}`}
    </style>
  );
}

/**
 * Connect, one component for both decks (RWD-02; it was Connect and MobileConnect). The section is a frame: its
 * content is the fixed contact layer and the jellyfish scene. On the desktop deck it is a pinned page of the scrolled
 * deck (the connect timeline targets #connect-page1); on the phone deck a full-height panel shown while current.
 */
export default function Connect() {
  const phone = useDeviceProfile()?.tree === 'phone';
  const shown = useAtomValue(phoneSectionShownAtom('connect_page'));
  const noWebGL = useExperienceMode() === 'static';

  return (
    <div
      id={NAV.connect_page.id}
      className={clsx(phone ? 'relative h-svh overflow-hidden' : 'page-container connect', phone && !shown && 'hidden')}
    >
      {!phone && <div id="connect-page1" className="-z-10 h-screen w-screen" />}
      {noWebGL && (
        <ErrorBoundary fallback={<PlainConnect phone={phone} shown={shown} />} onError={captureException}>
          {phone ? <StaticPhoneConnect /> : <StaticDesktopConnect />}
        </ErrorBoundary>
      )}
    </div>
  );
}
