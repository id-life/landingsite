'use client';

import type { ImgHTMLAttributes } from 'react';
import { NAV_LIST, type SectionId } from '@/components/nav/nav';
import { useSectionAssets } from '@/hooks/useDeferredAssets';

type SectionImageProps = Omit<ImgHTMLAttributes<HTMLImageElement>, 'src'> & {
  /** The section the image belongs to. */
  section: SectionId;
  src: string;
  alt: string;
};

/**
 * An image of a later section of the experience, requested only once that section's files may load (useSectionAssets:
 * the landing section and its neighbours at once, a section further on as the visitor approaches it or once the intro
 * has revealed the UI). Until then the element is in place without its address, so nothing else about it changes.
 */
export default function SectionImage({ section, src, alt, ...rest }: SectionImageProps) {
  const wanted = useSectionAssets(NAV_LIST.findIndex((item) => item.id === section));
  return <img {...rest} alt={alt} src={wanted ? src : undefined} />;
}
