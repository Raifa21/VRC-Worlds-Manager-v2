import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useVirtualizer } from '@tanstack/react-virtual';

interface UseGridVirtualizerOptions {
  itemCount: number;
  cardWidth: number;
  cardHeight: number;
  gap: number;
  containerRef: React.RefObject<HTMLDivElement | null>;
}

const isScrollable = (el: HTMLElement) => {
  const style = window.getComputedStyle(el);
  return (
    style.overflowY === 'auto' ||
    style.overflowY === 'scroll' ||
    style.overflow === 'auto' ||
    style.overflow === 'scroll'
  );
};

export function useGridVirtualizer({
  itemCount,
  cardWidth,
  cardHeight,
  gap,
  containerRef,
}: UseGridVirtualizerOptions) {
  const gridRef = useRef<HTMLDivElement>(null);
  const [scrollElement, setScrollElement] = useState<HTMLElement | null>(null);
  const [gridWidth, setGridWidth] = useState<number>(0);
  const [scrollMargin, setScrollMargin] = useState<number>(0);

  // Locate the nearest scrollable ancestor (prefers caller-provided containerRef if scrollable).
  // If caller passed an unattached ref (e.g. findGridRef), populate it with the discovered scroller.
  useLayoutEffect(() => {
    const gridEl = gridRef.current;
    if (!gridEl) return;

    let found: HTMLElement | null = null;
    let attachedCallerRef = false;

    if (
      containerRef.current &&
      containerRef.current !== gridEl &&
      isScrollable(containerRef.current)
    ) {
      found = containerRef.current;
    } else {
      let parent = gridEl.parentElement;
      while (parent) {
        if (isScrollable(parent)) {
          found = parent;
          break;
        }
        parent = parent.parentElement;
      }
      if (!containerRef.current && found instanceof HTMLElement) {
        (containerRef as React.MutableRefObject<HTMLElement | null>).current =
          found;
        attachedCallerRef = true;
      }
    }

    setScrollElement(found);

    return () => {
      if (attachedCallerRef && containerRef.current === found) {
        (containerRef as React.MutableRefObject<HTMLElement | null>).current =
          null;
      }
    };
  }, [containerRef]);

  // Keep grid inner width and vertical offset within the scroll container in sync on resize
  useLayoutEffect(() => {
    const gridEl = gridRef.current;
    if (!gridEl) return;

    const updateMetrics = () => {
      const style = window.getComputedStyle(gridEl);
      const padX =
        (parseFloat(style.paddingLeft) || 0) +
        (parseFloat(style.paddingRight) || 0);
      const innerWidth = Math.max(0, gridEl.clientWidth - padX);
      setGridWidth((prev) => (prev === innerWidth ? prev : innerWidth));

      if (scrollElement) {
        const gridRect = gridEl.getBoundingClientRect();
        const scrollRect = scrollElement.getBoundingClientRect();
        const padTop = parseFloat(style.paddingTop) || 0;
        const nextMargin = Math.max(
          0,
          Math.round(
            gridRect.top - scrollRect.top + scrollElement.scrollTop + padTop,
          ),
        );
        setScrollMargin((prev) => (prev === nextMargin ? prev : nextMargin));
      }
    };

    updateMetrics();

    const observer = new ResizeObserver(updateMetrics);
    observer.observe(gridEl);
    if (gridEl.parentElement?.previousElementSibling instanceof HTMLElement) {
      observer.observe(gridEl.parentElement.previousElementSibling);
    }
    if (scrollElement) {
      observer.observe(scrollElement);
      for (const child of Array.from(scrollElement.children)) {
        if (child instanceof HTMLElement && child !== gridEl) {
          observer.observe(child);
        }
      }
    }

    return () => observer.disconnect();
  }, [scrollElement]);

  const columns = useMemo(() => {
    if (gridWidth <= 0) return 1;
    return Math.max(1, Math.floor((gridWidth + gap) / (cardWidth + gap)));
  }, [gridWidth, cardWidth, gap]);

  const rowCount = Math.ceil(itemCount / columns);
  const rowEstimate = cardHeight + gap;

  const rowVirtualizer = useVirtualizer({
    count: rowCount,
    getScrollElement: () => scrollElement,
    estimateSize: useCallback(() => rowEstimate, [rowEstimate]),
    overscan: 3,
    scrollMargin,
  });

  // Re-measure cached row sizes when cardSize changes
  useEffect(() => {
    rowVirtualizer.measure();
  }, [rowVirtualizer, rowEstimate]);

  return {
    gridRef,
    columns,
    scrollMargin,
    rowVirtualizer,
  };
}
