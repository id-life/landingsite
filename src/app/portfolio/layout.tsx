import React, { ReactNode } from 'react';
import Style from '@/app/(home)/_components/Style';
import ExperienceHeader from '@/components/site/ExperienceHeader';
import type { Metadata } from 'next';
import { buildMetadata } from '@/lib/seo/metadata';
import { pageMeta } from '@/content/pages';
import { getPortfolioJsonLd } from './_components/portfolioProfiles';
import PortfolioSEO from './_components/PortfolioSEO';
import JsonLd from '@/components/seo/JsonLd';
import HeroPreloads from '@/components/gl/HeroPreloads';

// Title topic and description from the content layer (src/content/pages.ts), shared with llms.txt.
const PAGE = pageMeta('portfolio');

// The owner's own tab title (src/content/pages.ts tabTitle), og:title the same, no keywords (SEO-06).
export const metadata: Metadata = buildMetadata(PAGE);

export default function PortfolioLayout({ children }: { children: ReactNode }) {
  const jsonLd = getPortfolioJsonLd();

  return (
    <>
      <HeroPreloads />
      <JsonLd data={jsonLd} />
      <PortfolioSEO />
      <Style />
      <ExperienceHeader />
      {children}
    </>
  );
}
