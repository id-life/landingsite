import BilibiliSVG from '@/../public/svgs/bilibili.svg?component';
import ContactEmailSVG from '@/../public/svgs/contact-email.svg?component';
import HomeSVG from '@/../public/svgs/home.svg?component';
import LinkedinSVG from '@/../public/svgs/linkedin.svg?component';
import MediaSVG from '@/../public/svgs/media.svg?component';
import RedbookSVG from '@/../public/svgs/redbook.svg?component';
import SpotifySVG from '@/../public/svgs/spotify.svg?component';
import WechatSVG from '@/../public/svgs/wechat.svg?component';
import XiaoyuzhouSVG from '@/../public/svgs/xiaoyuzhou.svg?component';
import YoutubeSVG from '@/../public/svgs/youtube.svg?component';
import CornerBorder from '@/components/common/CornerBorder';
import InfoSVG from '@/../public/svgs/info.svg?component';
import { Links, MediaLinkType } from '@/constants/links';
import { ORG_ADDRESS_TEXT, ORG_EMAIL, ORG_MAILTO } from '@/constants/contact';
import type { NewsletterPlacement } from '@/utils/newsletter';
import FooterContactForm from './FooterContactForm';
import { clsx } from 'clsx';
import { PrivacyChoicesLink } from '@/components/consent/PrivacyChoicesLink';
import { SUBSCRIBE_PROMISE } from '@/content/subscribe';

// Two columns only in a low window (the compact height of device-classes.ts) that is at least 600 px wide.
const LANDSCAPE_GRID =
  '[@media(max-height:479.98px)_and_(min-width:600px)]:grid [@media(max-height:479.98px)_and_(min-width:600px)]:grid-cols-2 [@media(max-height:479.98px)_and_(min-width:600px)]:items-center [@media(max-height:479.98px)_and_(min-width:600px)]:gap-x-10';
const LANDSCAPE_NO_RULE = '[@media(max-height:479.98px)_and_(min-width:600px)]:hidden';

/**
 * No hooks (PERF-10): on the news pages it renders on the server; the form is its one client island and channel links
 * are tracked by the page's delegated LinkTracker (data-channel). placement: 'connect' in the phone Connect contact panel, 'footer' at the foot of the news pages. */
export default function FooterContactContent({
  placement = 'connect',
  landscapeColumns = false,
}: {
  placement?: NewsletterPlacement;
  /**
   * The phone Connect panel on a phone held sideways (a low window at least 600 px wide): the channels and address on
   * the left, the form on the right, so all of it fits the low window. A low window narrower than that keeps the one
   * column and scrolls: its two columns lay over each other (a tap on MEDIAKIT reached the email field at 480 x 320). In one column the panel was 69 px taller than the room it has on an
   * 844 x 390 screen, and the email field and Submit were cut at its lower edge.
   */
  landscapeColumns?: boolean;
}) {
  const mediaRows = [
    [
      { type: MediaLinkType.Youtube, label: 'YOUTUBE', Icon: YoutubeSVG, iconClassName: 'size-4' },
      {
        type: MediaLinkType.Linkedin,
        label: 'LINKEDIN',
        Icon: LinkedinSVG,
        iconClassName: '-mt-0.5 size-4',
      },
      { type: MediaLinkType.Spotify, label: 'SPOTIFY', Icon: SpotifySVG, iconClassName: 'size-4' },
      { type: MediaLinkType.Media, label: 'MEDIAKIT', Icon: MediaSVG, iconClassName: 'size-4' },
    ],
    [
      { type: MediaLinkType.Xiaoyuzhou, label: '小宇宙', Icon: XiaoyuzhouSVG, iconClassName: 'size-4' },
      { type: MediaLinkType.Bilibili, label: 'BILIBILI', Icon: BilibiliSVG, iconClassName: 'size-4' },
      { type: MediaLinkType.Redbook, label: '小红书', Icon: RedbookSVG, iconClassName: 'size-4' },
      { type: MediaLinkType.Wechat, label: '公众号', Icon: WechatSVG, iconClassName: 'size-4' },
    ],
  ];

  return (
    // A named region (the phone panel is portalled outside <main>): axe region rule. Not "Connect": the section already has that name.
    <section aria-label="Contact and subscribe" className={clsx('text-black', landscapeColumns && LANDSCAPE_GRID)}>
      <div>
        <div className="flex items-baseline justify-between gap-4">
          <h3 className="font-display text-2xl/[1.875rem] font-bold uppercase">CONNECT</h3>
          <div className="flex flex-col items-end gap-1">
            <PrivacyChoicesLink className="font-display text-[0.625rem]/3 font-bold underline opacity-60" />
          </div>
        </div>
        <div className="mt-3">
          {mediaRows.map((row, rowIndex) => (
            <div key={rowIndex} className={clsx('flex justify-between gap-2', rowIndex === 1 && 'mt-4')}>
              {row.map(({ type, label, Icon, iconClassName }) => (
                <a
                  key={type}
                  data-channel={type}
                  data-placement={placement}
                  href={Links[type]}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex-center relative h-[1.5625rem] w-[4.8125rem] cursor-pointer gap-1 tap-area"
                >
                  <CornerBorder hoverColor="#000" size="4px" color="#666" />
                  <Icon className={clsx(iconClassName, 'fill-black')} />
                  <span className="whitespace-nowrap font-display text-[0.625rem]/3 font-bold">{label}</span>
                </a>
              ))}
            </div>
          ))}
        </div>
        {/* The email is a mailto link (it was the uppercase literal CONTACT@ID.LIFE in a span). */}
        <address className="mt-4 flex flex-col gap-1.5 font-display text-xs/[0.9375rem] font-bold uppercase not-italic">
          <div className="flex items-center gap-1">
            {/* viewBox passed here: the SVG loader drops one equal to the width and height, so on an upright tablet the
              drawing stayed 20 px while its box grew with the phone version. */}
            <HomeSVG aria-hidden="true" viewBox="0 0 20 20" className="size-5" />
            <span>{ORG_ADDRESS_TEXT}</span>
          </div>
          <a href={ORG_MAILTO} data-track-placement={placement} className="relative flex w-fit items-center gap-1 tap-area">
            <ContactEmailSVG aria-hidden="true" viewBox="0 0 20 20" className="size-5" />
            <span>{ORG_EMAIL}</span>
          </a>
        </address>
      </div>
      <div className={clsx('my-4 h-px w-full bg-black/20', landscapeColumns && LANDSCAPE_NO_RULE)} />
      <div>
        <FooterContactForm placement={placement} />
        <div className="mt-3 flex gap-1.5 font-text text-xs/5 font-semibold text-ink-muted">
          <InfoSVG className="size-4 shrink-0" />
          {SUBSCRIBE_PROMISE.priorityAccess}
        </div>
      </div>
    </section>
  );
}
