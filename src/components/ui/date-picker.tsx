'use client';

import * as React from 'react';
import {
  Calendar as CalendarIcon,
  ChevronLeft,
  ChevronRight,
  X,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { LocalizationContext } from '@/components/localization-context';
import { cn } from '@/lib/utils';

const MIN_YEAR = 2014;

interface DatePickerProps {
  value: string; // YYYY-MM-DD or ''
  onChange: (value: string) => void;
  placeholder?: string;
  className?: string;
  align?: 'start' | 'end';
  side?: 'bottom' | 'top';
  minDate?: string; // YYYY-MM-DD
  maxDate?: string; // YYYY-MM-DD
}

const WEEKDAYS = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];
const MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

function parseDate(
  value: string,
): { year: number; month: number; day: number } | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]) - 1;
  const day = Number(match[3]);
  if (month < 0 || month > 11 || day < 1 || day > 31) return null;
  const d = new Date(year, month, day);
  if (
    d.getFullYear() !== year ||
    d.getMonth() !== month ||
    d.getDate() !== day
  ) {
    return null;
  }
  return { year, month, day };
}

function formatDate(year: number, month: number, day: number): string {
  const y = String(year).padStart(4, '0');
  const m = String(month + 1).padStart(2, '0');
  const d = String(day).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function DatePicker({
  value,
  onChange,
  placeholder = 'YYYY-MM-DD',
  className,
  align = 'start',
  side = 'bottom',
  minDate,
  maxDate,
}: DatePickerProps) {
  const { language } = React.useContext(LocalizationContext);
  const [open, setOpen] = React.useState(false);
  const [inputValue, setInputValue] = React.useState(value);
  const containerRef = React.useRef<HTMLDivElement>(null);
  const inputRef = React.useRef<HTMLInputElement>(null);
  const parsed = parseDate(value);
  const now = new Date();
  const [viewYear, setViewYear] = React.useState(
    parsed?.year ?? now.getFullYear(),
  );
  const [viewMonth, setViewMonth] = React.useState(
    parsed?.month ?? now.getMonth(),
  );

  React.useEffect(() => {
    setInputValue(value);
    const p = parseDate(value);
    if (p) {
      setViewYear(p.year);
      setViewMonth(p.month);
    }
  }, [value]);

  React.useEffect(() => {
    if (!open) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    return () => document.removeEventListener('mousedown', handlePointerDown);
  }, [open]);

  const currentYear = now.getFullYear();
  const maxYear = currentYear + 1;
  const years = React.useMemo(() => {
    const arr: number[] = [];
    for (let y = maxYear; y >= MIN_YEAR; y--) {
      arr.push(y);
    }
    return arr;
  }, [maxYear]);

  const weekdays = React.useMemo(() => {
    try {
      const fmt = new Intl.DateTimeFormat(language, { weekday: 'short' });
      // 2024-01-07 is a Sunday
      return Array.from({ length: 7 }, (_, i) =>
        fmt.format(new Date(2024, 0, 7 + i)),
      );
    } catch {
      return WEEKDAYS;
    }
  }, [language]);

  const months = React.useMemo(() => {
    try {
      const fmt = new Intl.DateTimeFormat(language, { month: 'short' });
      return Array.from({ length: 12 }, (_, i) =>
        fmt.format(new Date(2024, i, 1)),
      );
    } catch {
      return MONTHS;
    }
  }, [language]);

  const firstDayOfMonth = new Date(viewYear, viewMonth, 1).getDay();
  const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();

  const isOutOfBounds = (formatted: string) => {
    if (minDate && formatted < minDate) return true;
    if (maxDate && formatted > maxDate) return true;
    return false;
  };

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const next = e.target.value;
    setInputValue(next);
    if (!open) setOpen(true);

    const trimmed = next.trim();
    if (trimmed === '') {
      onChange('');
      return;
    }

    // Live-sync calendar year & month as the user types (e.g. "2023" or "2023-07")
    const yearMatch = /^(\d{4})(?:-(\d{1,2}))?/.exec(trimmed);
    if (yearMatch) {
      const y = Number(yearMatch[1]);
      if (y >= 2014 && y <= currentYear + 1) {
        setViewYear(y);
      }
      if (yearMatch[2]) {
        const m = Number(yearMatch[2]);
        if (m >= 1 && m <= 12) {
          setViewMonth(m - 1);
        }
      }
    }

    const p = parseDate(trimmed);
    if (p) {
      const formatted = formatDate(p.year, p.month, p.day);
      if (!isOutOfBounds(formatted)) {
        setViewYear(p.year);
        setViewMonth(p.month);
        onChange(formatted);
      }
    }
  };

  const handleInputBlur = () => {
    const trimmed = inputValue.trim();
    if (trimmed === '') {
      onChange('');
      return;
    }
    const p = parseDate(trimmed);
    if (p) {
      const formatted = formatDate(p.year, p.month, p.day);
      if (!isOutOfBounds(formatted)) {
        setInputValue(formatted);
        onChange(formatted);
        return;
      }
    }
    setInputValue(value);
  };

  const canGoPrev = viewYear > MIN_YEAR || viewMonth > 0;
  const canGoNext = viewYear < maxYear || viewMonth < 11;

  const handlePrevMonth = () => {
    if (!canGoPrev) return;
    if (viewMonth === 0) {
      setViewMonth(11);
      setViewYear((y) => Math.max(MIN_YEAR, y - 1));
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const handleNextMonth = () => {
    if (!canGoNext) return;
    if (viewMonth === 11) {
      setViewMonth(0);
      setViewYear((y) => Math.min(maxYear, y + 1));
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  const handleSelectDay = (day: number) => {
    const formatted = formatDate(viewYear, viewMonth, day);
    setInputValue(formatted);
    onChange(formatted);
    setOpen(false);
  };

  return (
    <div ref={containerRef} className={cn('relative flex-1', className)}>
      <div className="relative flex items-center">
        <Input
          ref={inputRef}
          type="text"
          inputMode="numeric"
          value={inputValue}
          onChange={handleInputChange}
          onBlur={handleInputBlur}
          onFocus={() => setOpen(true)}
          onClick={() => setOpen(true)}
          onKeyDown={(e) => {
            if (e.key === 'Escape' && open) {
              e.stopPropagation();
              setOpen(false);
            }
          }}
          placeholder={placeholder}
          className={cn('h-9 pr-14', !inputValue && 'text-muted-foreground')}
        />

        {inputValue && (
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => {
              setInputValue('');
              onChange('');
            }}
            aria-label="Clear date"
            className="absolute right-8 top-1/2 -translate-y-1/2 rounded-sm p-0.5 text-muted-foreground hover:bg-accent hover:text-foreground"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        )}

        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => {
            setOpen((prev) => {
              const next = !prev;
              if (next) {
                inputRef.current?.focus();
              }
              return next;
            });
          }}
          aria-label="Toggle calendar"
          className="absolute right-2 top-1/2 -translate-y-1/2 rounded-sm p-1 text-muted-foreground hover:bg-accent hover:text-foreground"
        >
          <CalendarIcon className="h-4 w-4" />
        </button>
      </div>

      {open && (
        <div
          onMouseDown={(e) => {
            // Keep focus in the text input unless interacting with the month/year selects
            if ((e.target as HTMLElement).tagName !== 'SELECT') {
              e.preventDefault();
            }
          }}
          className={cn(
            'absolute z-50 w-[272px] rounded-md border bg-popover p-3 text-popover-foreground shadow-md',
            align === 'end' ? 'right-0' : 'left-0',
            side === 'top' ? 'bottom-full mb-1' : 'top-full mt-1',
          )}
        >
          <div className="flex items-center justify-between gap-1 mb-2">
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="h-7 w-7"
              disabled={!canGoPrev}
              onClick={handlePrevMonth}
            >
              <ChevronLeft className="h-4 w-4" />
            </Button>
            <div className="flex items-center gap-1">
              <select
                value={viewMonth}
                onChange={(e) => setViewMonth(Number(e.target.value))}
                className="h-7 rounded-md border border-input bg-background px-1.5 text-xs focus:outline-none focus:ring-1 focus:ring-ring"
              >
                {months.map((label, idx) => (
                  <option key={idx} value={idx}>
                    {label}
                  </option>
                ))}
              </select>
              <select
                value={viewYear}
                onChange={(e) => setViewYear(Number(e.target.value))}
                className="h-7 rounded-md border border-input bg-background px-1.5 text-xs focus:outline-none focus:ring-1 focus:ring-ring"
              >
                {years.map((y) => (
                  <option key={y} value={y}>
                    {y}
                  </option>
                ))}
              </select>
            </div>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="h-7 w-7"
              disabled={!canGoNext}
              onClick={handleNextMonth}
            >
              <ChevronRight className="h-4 w-4" />
            </Button>
          </div>

          <div className="grid grid-cols-7 gap-1 text-center text-[11px] text-muted-foreground mb-1">
            {weekdays.map((d, idx) => (
              <div key={idx} className="py-1 font-medium">
                {d}
              </div>
            ))}
          </div>

          <div className="grid grid-cols-7 gap-1">
            {Array.from({ length: firstDayOfMonth }).map((_, idx) => (
              <div key={`empty-${idx}`} />
            ))}
            {Array.from({ length: daysInMonth }).map((_, idx) => {
              const day = idx + 1;
              const formatted = formatDate(viewYear, viewMonth, day);
              const disabled = isOutOfBounds(formatted);
              const isSelected =
                parsed?.year === viewYear &&
                parsed?.month === viewMonth &&
                parsed?.day === day;
              return (
                <button
                  key={day}
                  type="button"
                  disabled={disabled}
                  onClick={() => handleSelectDay(day)}
                  className={cn(
                    'h-8 w-8 rounded-md text-xs font-normal transition-colors',
                    disabled
                      ? 'text-muted-foreground/40 cursor-not-allowed'
                      : 'hover:bg-accent hover:text-accent-foreground',
                    isSelected &&
                      'bg-primary text-primary-foreground hover:bg-primary hover:text-primary-foreground',
                  )}
                >
                  {day}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
