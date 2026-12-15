'use client';

import CheckedSVG from '@/../public/svgs/checked.svg?component';
import { NAV } from '@/components/nav/nav';
import BilibiliSVG from '@/../public/svgs/bilibili.svg?component';
import LinkedinSVG from '@/../public/svgs/linkedin.svg?component';
import LoadingSVG from '@/../public/svgs/loading.svg?component';
import MediaSVG from '@/../public/svgs/media.svg?component';
import RedbookSVG from '@/../public/svgs/redbook.svg?component';
import SpotifySVG from '@/../public/svgs/spotify.svg?component';
import WechatSVG from '@/../public/svgs/wechat.svg?component';
import XiaoyuzhouSVG from '@/../public/svgs/xiaoyuzhou.svg?component';
import YoutubeSVG from '@/../public/svgs/youtube.svg?component';
import CornerBorder from '@/components/common/CornerBorder';
import SectionImage from '@/components/common/SectionImage';
import InfoSVG from '@/../public/svgs/info.svg?component';
import { Links, MediaLinkType, MediaLinkTypeKey } from '@/constants/links';
import { ORG_ADDRESS_TEXT, ORG_EMAIL, ORG_MAILTO } from '@/constants/contact';
import { submitNewsletter } from '@/utils/newsletter';
import HoneypotField from '@/components/forms/HoneypotField';
import { FloatingPortal } from '@floating-ui/react';
import { clsx } from 'clsx';
import { useMemo, useState } from 'react';
import { SubmitHandler, useForm } from 'react-hook-form';
import { trackChannelLink } from '@/lib/analytics/social';
import { PrivacyChoicesLink } from '@/components/consent/PrivacyChoicesLink';
import { SUBSCRIBE_PROMISE } from '@/content/subscribe';

type Inputs = {
  EMAIL: string;
  website: string;
};

export default function ContactBand() {
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [isSubmitted, setIsSubmitted] = useState<boolean>(false);

  const {
    register,
    handleSubmit,
    formState: { errors },
    setError,
  } = useForm<Inputs>();
  const onFormSubmit: SubmitHandler<Inputs> = async (formData) => {
    setIsSubmitting(true);
    const result = await submitNewsletter({ email: formData.EMAIL, website: formData.website }, 'connect');
    setIsSubmitting(false);
    if (!result.ok) {
      setError('EMAIL', { type: 'server', message: result.message });
      return;
    }
    setIsSubmitted(true);
  };

  const handleLinkClick = (type: MediaLinkTypeKey) => trackChannelLink(type, Links[type], 'connect');

  const mediaRows = useMemo(
    () => [
      [
        { type: MediaLinkType.Youtube, label: 'YOUTUBE', Icon: YoutubeSVG, iconClassName: 'size-6' },
        {
          type: MediaLinkType.Linkedin,
          label: 'LINKEDIN',
          Icon: LinkedinSVG,
          iconClassName: '-mt-0.5 size-6',
        },
        { type: MediaLinkType.Spotify, label: 'SPOTIFY', Icon: SpotifySVG, iconClassName: 'size-6' },
        { type: MediaLinkType.Media, label: 'MEDIAKIT', Icon: MediaSVG, iconClassName: 'size-6' },
      ],
      [
        { type: MediaLinkType.Xiaoyuzhou, label: '小宇宙', Icon: XiaoyuzhouSVG, iconClassName: 'size-6' },
        { type: MediaLinkType.Bilibili, label: 'BILIBILI', Icon: BilibiliSVG, iconClassName: 'size-6' },
        { type: MediaLinkType.Redbook, label: '小红书', Icon: RedbookSVG, iconClassName: 'size-6' },
        { type: MediaLinkType.Wechat, label: '公众号', Icon: WechatSVG, iconClassName: 'size-6' },
      ],
    ],
    [],
  );

  return (
    <>
      {/* preserveTabOrder off: the band is no floating element and has no anchor to keep an order around, and the
          portal's own focus management gave its controls tabindex -1 as soon as the focus left them, so Tab could
          never come back in (forward or backward; checker B). In the document it follows the page, so Tab reaches
          it after the experience's sections, as it did on the first visit. */}
      <FloatingPortal preserveTabOrder={false}>
        {/* Portalled out of the sections, the band says which section it belongs to: a control in it reached by Tab
            brings the deck to Connect, where the band is shown (useSkipToSection). */}
        <div
          data-section-of={NAV.connect_page.id}
          className="page-footer-contact fixed bottom-[-100vh] z-10 flex w-full items-center justify-center mobile:inset-x-5 mobile:h-auto mobile:w-auto"
        >
          {/* A named region: the panel sits outside <main>, so without a landmark axe counts each of its parts (region). */}
          <section
            aria-label="Contact and subscribe"
            className="footer-contact-clip items mx-10 flex w-full justify-between bg-white/40 p-10 backdrop-blur mobile:p-4"
          >
            <div className="mb-7.5 font-display font-bold uppercase">
              <p className="text-tone-650">Media</p>
              <div className="mt-7">
                {mediaRows.map((row, rowIndex) => (
                  <div key={rowIndex} className={clsx('flex gap-5', rowIndex === 1 && 'mt-4')}>
                    {/* On touch screens each link's touch area grows to 44 px tall but never past half of the 1-unit gap
                    between the two rows, so it reaches only space that is nobody's (at 1024x768 the links are 21 px
                    tall and 8.5 px apart, and a full 44 px area reached 3 px into the other row's link). */}
                    {row.map(({ type, label, Icon, iconClassName }) => (
                      <a
                        key={type}
                        onClick={() => handleLinkClick(type)}
                        href={Links[type]}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="group relative flex h-10 w-[123px] cursor-pointer items-center justify-center gap-1 transition duration-300 tap-area hover:text-accent coarse:before:h-[min(max(100%,44px),calc(100%_+_1rem))]"
                      >
                        <CornerBorder />
                        <Icon className={clsx(iconClassName, 'fill-black transition duration-300 group-hover:fill-accent')} />
                        <span className="font-display text-base/5 font-bold uppercase">{label}</span>
                      </a>
                    ))}
                  </div>
                ))}
              </div>
            </div>
            {/* The original's sizes (the owner's rule on font sizes); the privacy-choices link (DATA-01) shares the
                label's row so the column keeps the original's height. */}
            <div className="font-display text-base/5 font-bold">
              <div className="flex items-baseline justify-between gap-6">
                <p className="uppercase text-tone-650">Contact</p>
                <div className="flex items-baseline gap-4">
                  <PrivacyChoicesLink className="text-xs normal-case underline opacity-60 hover:opacity-100" />
                </div>
              </div>
              {/* The email is a mailto link (it was plain text in capitals) and both lines come from the entity
                  constants instead of repeated literals. */}
              {/* In capitals, as the original panel. */}
              <address className="uppercase not-italic">
                <div className="mt-7 flex items-center justify-start gap-1.5">
                  <SectionImage section="connect_page" src="/svgs/home.svg" width={20} height={20} alt="" />
                  {ORG_ADDRESS_TEXT}
                </div>
                <a
                  href={ORG_MAILTO}
                  data-track-placement="connect"
                  className="relative mt-3 flex w-fit items-center justify-start gap-1.5 transition duration-300 tap-area hover:text-accent"
                >
                  <SectionImage section="connect_page" src="/svgs/contact-email.svg" width={20} height={20} alt="" />
                  {ORG_EMAIL}
                </a>
              </address>
            </div>
            <div className="font-display text-base/5 font-bold">
              <p className="uppercase text-tone-650">SUBSCRIBE</p>
              <form
                id="subscribe-form"
                noValidate
                className="relative mt-8 flex gap-4 mobile:mt-5 mobile:gap-3 mobile:px-0"
                onSubmit={handleSubmit(onFormSubmit)}
              >
                {errors.EMAIL && (
                  <span
                    id="connect-subscribe-error"
                    role="alert"
                    className="absolute -top-6 font-text text-xs font-semibold text-accent"
                  >
                    {errors.EMAIL.message}
                  </span>
                )}
                <HoneypotField {...register('website')} />
                <label htmlFor="connect-subscribe-email" className="sr-only">
                  Email
                </label>
                <div className={clsx('flex-1 border-2 p-2', errors.EMAIL ? 'border-accent' : 'border-black')}>
                  <input
                    id="connect-subscribe-email"
                    className="w-[18rem] bg-transparent text-sm font-semibold mobile:text-xs/5 coarse:text-[16px]"
                    placeholder="Please enter email"
                    type="email"
                    inputMode="email"
                    autoComplete="email"
                    required
                    aria-invalid={errors.EMAIL ? true : undefined}
                    aria-describedby={errors.EMAIL ? 'connect-subscribe-error' : undefined}
                    defaultValue=""
                    {...register('EMAIL', {
                      required: 'Please fill in this field',
                      pattern: {
                        value: /^[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}$/i,
                        message: 'Please enter email address',
                      },
                    })}
                  />
                </div>
                <div className="footer-submit-clip relative w-[10.5rem] bg-accent text-white mobile:w-[5.625rem]">
                  {isSubmitting ? (
                    <div className="absolute left-0 top-0 z-[20] flex h-full w-full items-center justify-center bg-accent">
                      <LoadingSVG className="w-6 animate-spin stroke-white stroke-[3]" />
                    </div>
                  ) : null}
                  {isSubmitted ? (
                    <div className="absolute left-0 top-0 z-[20] flex h-full w-full items-center justify-center bg-accent font-bold">
                      <CheckedSVG className="w-6 stroke-white stroke-[3]" /> Success
                    </div>
                  ) : null}
                  <input
                    className="w-full cursor-pointer py-3 text-base/5 font-bold mobile:font-semibold"
                    type="submit"
                    value="Submit"
                  />
                </div>
              </form>
              <div className="mt-3.5 flex gap-1.5 font-text text-xs font-semibold">
                <InfoSVG className="size-4" />
                {SUBSCRIBE_PROMISE.priorityAccess}
              </div>
            </div>
          </section>
        </div>
      </FloatingPortal>
    </>
  );
}
