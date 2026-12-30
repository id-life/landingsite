import ArrowDownSVG from '@/../public/svgs/arrow.svg?component';
import { currentPageAtom, currentPageIndexAtom, navigateToAtom } from '@/atoms';
import { useThrottle } from '@/hooks/useThrottle';
import { cn } from '@/utils';
import { useAtomValue, useSetAtom } from 'jotai';
import { useMemo } from 'react';
import { hasBlackArrow, NAV_LIST } from '../nav/nav';
import { sectionName } from './SectionPager';

interface PageArrowsProps {
  className?: string;
}

export default function PageArrows({ className }: PageArrowsProps) {
  const currentPage = useAtomValue(currentPageAtom);
  // The laptop deck has no inner pages: an arrow always goes to the neighbouring section. It neither reads nor writes
  // the inner-page atoms, which belong to the phone deck's paged sections (SectionPager, Portfolio, Spectrum). It used
  // to set their count to 0 whenever it was not 0; a tablet turned to landscape and back then came back to a paged
  // section whose pages the phone's arrows no longer knew, and the first tap left the section.

  const isConnectPage = useMemo(() => {
    // Connect页面不展示向下箭头
    return currentPage.id === 'connect_page';
  }, [currentPage.id]);

  return (
    <div className={cn('pointer-events-auto z-20 flex flex-col items-center gap-5', className)}>
      <div className="flex-center order-1 gap-3 mobile:order-2">
        <ArrowItem isUp />
        {!isConnectPage && <ArrowItem />}
      </div>
    </div>
  );
}

function ArrowItem({ isUp, onClick }: { isUp?: boolean; onClick?: () => void }) {
  const currentPage = useAtomValue(currentPageAtom);
  const currentPageIndex = useAtomValue(currentPageIndexAtom);
  const setNavigateTo = useSetAtom(navigateToAtom);
  const throttleTime = useMemo(() => {
    if (currentPage.id === 'connect_page') return 2000;
    return 500;
  }, [currentPage]);

  const handleClick = useThrottle(() => {
    onClick?.();
    setNavigateTo(NAV_LIST[currentPageIndex + (isUp ? -1 : 1)]);
  }, throttleTime);

  // Named as the phone version's arrows are (SectionPager): the section a press goes to.
  const target = NAV_LIST[currentPageIndex + (isUp ? -1 : 1)];
  const label = `${isUp ? 'Previous' : 'Next'}${target ? `: ${sectionName(target.title)}` : ''} section`;

  // A button (a Tab stop; Enter and Space press it), drawn as the div it was.
  return (
    <button
      type="button"
      aria-label={label}
      className={cn(
        'flex-center h-10 w-10 cursor-pointer rounded-full bg-black/65 bg-opacity-65 backdrop-blur-sm',
        hasBlackArrow(currentPage.id) ? 'border border-white/25 bg-white/10' : 'bg-black/65',
      )}
      onClick={handleClick}
    >
      <ArrowDownSVG aria-hidden="true" className={cn('h-5 w-5 fill-white', { 'rotate-180': isUp })} />
    </button>
  );
}
