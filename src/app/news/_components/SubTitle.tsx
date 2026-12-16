'use client';

import RightSVG from '@/../public/svgs/twin/right.svg?component';
import ClipBorderSVG from '@/../public/svgs/twin/clip-border.svg?component';
import SubscribeSVG from '@/../public/svgs/news/subscribe.svg?component';
import { requestSubscribe } from '@/components/site/subscribe-events';
import { SUBSCRIBE_TRIGGER } from '@/hooks/subscribe-trigger';
import { COMPACT_HEIGHT_QUERY, WIDTH_CLASS_QUERY } from '@/styles/device-classes';

// The phone deck where its unit is 16 px (NewsStyle, PHONE_LAYOUT_UNIT): under 600 px wide, or under 480 px tall. The
// logo is drawn 5 units tall there, 268 x 80 px whatever the phone, so it can be offered at that size; wider phone
// windows (an upright tablet) draw it larger and keep the stored picture.
const LOGO_AT_16PX_UNIT_QUERY = `${WIDTH_CLASS_QUERY.compact}, ${COMPACT_HEIGHT_QUERY}`;

export default function SubTitle() {
  // A DOM event, not jotai (PERF-10): the page's SubscribePopup loads the popup on the first request.
  const handleSubscribeClick = () => requestSubscribe({ type: 'open', placement: 'content' });

  return (
    <div className="relative isolate border-2 border-white bg-[url(/imgs/news/news-logo-bg.webp)] bg-cover px-6 py-7.5 mobile:overflow-hidden mobile:p-3">
      {/* The stored picture is 1340x400, twice what the laptop deck draws. A phone draws it 80 px tall (5 units of 16 px),
          268 px wide, and takes a copy made at twice and three times that, by its screen's density (44 and 85 KB,
          instead of 96), at exactly the stored ratio, so its box is the same. A denser screen (3.5x, or a phone's page
          zoom) takes the stored picture, five times that size, as before: the 3x copy would be enlarged there and drawn
          softer. It is decoration, so it loads at low priority, after the featured cover (the page's LCP); in a
          <picture>, React does not preload it in the head either. */}
      <picture>
        <source
          media={LOGO_AT_16PX_UNIT_QUERY}
          srcSet="/imgs/news/news-logo-536.webp 2x, /imgs/news/news-logo-804.webp 3x, /imgs/news/news-logo.webp 5x"
        />
        <img
          className="absolute right-0 top-0 z-0 h-full mobile:-bottom-2.5 mobile:-right-1/3 mobile:top-auto mobile:h-[5rem]"
          src="/imgs/news/news-logo.webp"
          alt=""
          fetchPriority="low"
        />
      </picture>
      <h2 className="relative z-10 text-4xl font-bold uppercase text-accent mobile:text-lg/8">Join our longevity circle</h2>
      <p className="relative z-10 text-lg/7.5 font-semibold mobile:text-xs/4.5">
        For <span className="text-accent">priority</span> access to pioneer research
      </p>
      <button
        type="button"
        id="subscribe"
        {...SUBSCRIBE_TRIGGER}
        aria-haspopup="dialog"
        className="relative z-10 mt-4.5 block cursor-pointer gap-5 mobile:mt-3.5"
        onClick={handleSubscribeClick}
      >
        <span className="group relative flex h-[3.125rem] w-[12.25rem] items-center justify-between px-5 mobile:h-10 mobile:w-[9.25rem] mobile:px-3">
          <ClipBorderSVG className="absolute left-0 top-0 h-full w-full fill-accent" />
          <span className="flex-center gap-2 text-base font-semibold text-accent mobile:gap-1.5 mobile:text-sm/4">
            <SubscribeSVG className="w-5 fill-accent mobile:w-4" />
            SUBSCRIBE
          </span>
          <RightSVG className="fill-accent stroke-accent" />
        </span>
      </button>
    </div>
  );
}
