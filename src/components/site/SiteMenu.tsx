'use client';

import MenuCloseSVG from '@/../public/svgs/menu-close.svg?component';
import SubscribeBorderSVG from '@/../public/svgs/subscribe-border.svg?component';
import BilingualText from '@/components/common/BilingualText';
import Dialog from '@/components/dialog';
import { NAV_LIST } from '@/components/nav/nav';
import { STORAGE_KEY } from '@/constants/storage';
import { track } from '@/lib/analytics/track';
import { MENU_SECTION_DELAY_MS, playMenuItems } from '@/motion/menu';
import { getSectionState, goToSection } from '@/motion/sectionController';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, type MouseEvent } from 'react';
import { isPlainClick, isSection, SITE_NAV } from './site-nav';
import SubscribeTrigger from './SubscribeTrigger';

const ITEM = 'flex-center mobile-nav-item relative py-6 text-white opacity-0 [@media(max-height:740px)]:py-4';

/**
 * The phone menu sheet of the site header (NAV-04), the same on every route: the seven sections, then News, Podcast
 * and About, with the current one marked (aria-current). Inside the experience a section tap moves through the
 * section controller; elsewhere every item is a same-tab navigation. Loaded on the first open.
 */
export default function SiteMenu({
  open,
  onOpenChange: setOpen,
  currentId,
  inExperience,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  currentId: string | null;
  inExperience: boolean;
}) {
  const router = useRouter();

  useEffect(() => {
    if (!open) return;
    const id = setTimeout(() => playMenuItems('.mobile-nav-item', true), 300);
    return () => clearTimeout(id);
  }, [open]);

  // A section tap plays the original's order: the items drop out first, and 600 ms later the sheet closes as the
  // section changes (the phone driver holds a 'menu' move for the same 600 ms). Closing the sheet on the tap had it
  // gone about 0.6 s early, with the old section showing under it for about 0.35 s.
  const closeTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(closeTimer.current), []);
  const onItem = (event: MouseEvent<HTMLAnchorElement>, item: (typeof SITE_NAV)[number]) => {
    if (!isPlainClick(event)) return;
    event.preventDefault();
    playMenuItems('.mobile-nav-item', false);
    if (isSection(item)) track('nav_click', { target_section: item.id, source: 'mobile_menu' });
    if (inExperience && isSection(item)) {
      clearTimeout(closeTimer.current);
      closeTimer.current = setTimeout(() => setOpen(false), MENU_SECTION_DELAY_MS);
      goToSection(item.id, 'menu');
      return;
    }
    setOpen(false);
    // Leaving the experience for a content page: Back returns to the section the visitor left.
    if (inExperience) sessionStorage.setItem(STORAGE_KEY.MOBILE_RETURN_PAGE, NAV_LIST[getSectionState().index].id);
    router.push(item.href);
  };

  const sections = SITE_NAV.filter(isSection);

  return (
    <Dialog
      anim="slide"
      isDismiss
      // Focus starts on the first menu item, inside the sheet (its Subscribe and Close come first in the tab order).
      initialFocus={2}
      showCloseButton={false}
      overlayClassName="bg-black/60 backdrop-blur-sm"
      open={open}
      onOpenChange={setOpen}
      contentClassName="absolute left-0 top-0 w-full"
      render={({ close }) => (
        // Scrolls when ten items do not fit (short phones); items are tighter below 740 px of height.
        <div id="mobile-nav-menu" className="flex max-h-[100svh] w-full flex-col overflow-y-auto">
          <div className="flex flex-1 items-center justify-end gap-5 p-5">
            {/* One modal at a time: the menu closes, then the SUBSCRIBE dialog opens. */}
            <SubscribeTrigger
              onBeforeOpen={close}
              className="group relative flex h-10 w-33 cursor-pointer items-center justify-center text-label font-semibold uppercase text-white duration-300 tap data-[open=true]:text-accent mobile:h-8 mobile:w-24 mobile:text-caption"
            >
              <SubscribeBorderSVG className="absolute left-0 top-0 size-full stroke-white duration-300 group-data-[open=true]:stroke-accent" />
              Subscribe
            </SubscribeTrigger>
            <button
              type="button"
              aria-label="Close menu"
              onClick={close}
              // The menu button's box and place (SiteHeader): 44 px, taking 40 px in the row, at the row's top (on a
              // phone the 44 px SUBSCRIBE beside it makes the row 44 px; centred, the button would sit 2 px lower).
              className="flex items-center justify-center self-start tap mobile:-m-0.5 mobile:min-h-[2.75rem] mobile:min-w-[2.75rem]"
            >
              <MenuCloseSVG aria-hidden="true" viewBox="0 0 40 40" className="size-10 cursor-pointer" />
            </button>
          </div>
          {/* The seven sections only, as the original phone menus listed (no News, Podcast or About). */}
          {/* The sections stay where they were when the close button took 44 px of the row: the row is now as high as
              the larger of the 44 px SUBSCRIBE and the 40 px button, so the margin adds back what the row lost. */}
          <nav aria-label="Sections" className="mt-[calc(4rem_+_max(44px,2.75rem)_-_max(44px,2.5rem))] font-menu">
            {sections.map((item) => (
              <MenuLink key={item.id} item={item} current={currentId === item.id} onClick={onItem} />
            ))}
          </nav>
        </div>
      )}
    />
  );
}

function MenuLink({
  item,
  current,
  onClick,
}: {
  item: (typeof SITE_NAV)[number];
  current: boolean;
  onClick: (event: MouseEvent<HTMLAnchorElement>, item: (typeof SITE_NAV)[number]) => void;
}) {
  return (
    <a href={item.href} aria-current={current ? 'page' : undefined} onClick={(event) => onClick(event, item)} className={ITEM}>
      <span className="relative w-fit text-center text-label font-semibold uppercase">
        <BilingualText text={item.title} />
        {current && <span className="absolute -bottom-2.5 left-1/2 h-0.5 w-1/2 -translate-x-1/2 bg-white" />}
      </span>
    </a>
  );
}
