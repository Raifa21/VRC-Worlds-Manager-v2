import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog';
import SingleFilterItemSelector from '@/components/single-filter-item-selector';
import MultiFilterItemSelector from '@/components/multi-filter-item-selector';
import { useLocalization } from '@/hooks/use-localization';
import { Input } from '@/components/ui/input';
import { DatePicker } from '@/components/ui/date-picker';
import { useFolders } from '@/app/listview/hook/use-folders';
import {
  PLATFORM_OPTIONS,
  useWorldFiltersStore,
} from '@/app/listview/hook/use-filters';
import { Platform } from '@/lib/bindings';

interface AdvancedSearchPanelProps {
  onClose: () => void;
}

export function AdvancedSearchPanel({ onClose }: AdvancedSearchPanelProps) {
  const { t } = useLocalization();
  const { folders } = useFolders();
  const {
    authorFilter,
    tagFilters,
    excludeTagFilters,
    folderFilters,
    platformFilters,
    minCapacity,
    maxCapacity,
    publicationDateFrom,
    publicationDateTo,
    lastUpdatedFrom,
    lastUpdatedTo,
    memoTextFilter,
    setAuthorFilter,
    setTagFilters,
    setExcludeTagFilters,
    setFolderFilters,
    setPlatformFilters,
    setMinCapacity,
    setMaxCapacity,
    setPublicationDateFrom,
    setPublicationDateTo,
    setLastUpdatedFrom,
    setLastUpdatedTo,
    setMemoTextFilter,
    clearFilters,
    availableAuthors,
    availableTags,
  } = useWorldFiltersStore();

  const handleClearAll = () => {
    clearFilters();
  };

  const togglePlatform = (platform: Platform) => {
    if (platformFilters.includes(platform)) {
      setPlatformFilters(platformFilters.filter((p) => p !== platform));
    } else {
      setPlatformFilters([...platformFilters, platform]);
    }
  };

  const parseCapacityInput = (raw: string): number | null => {
    if (raw.trim() === '') return null;
    const parsed = Number.parseInt(raw, 10);
    return Number.isNaN(parsed) || parsed < 0 ? null : parsed;
  };

  return (
    <Dialog open={true} onOpenChange={onClose}>
      <DialogContent className="sm:max-w-[520px] max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{t('advanced-search:title')}</DialogTitle>
        </DialogHeader>

        <div className="grid grid-cols-1 gap-4 py-4">
          <div className="space-y-2">
            <Label htmlFor="author-filter">{t('general:author')}</Label>
            <SingleFilterItemSelector
              placeholder={t('advanced-search:search-author')}
              value={authorFilter}
              candidates={availableAuthors.map((a) => ({ label: a, value: a }))}
              onValueChange={setAuthorFilter}
              allowCustomValues={false}
              id="Author"
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="tag-filter">{t('general:tags')}</Label>
            <MultiFilterItemSelector
              placeholder={t('advanced-search:search-tags')}
              values={tagFilters}
              candidates={availableTags.map((tag) => ({
                label: tag,
                value: tag,
              }))}
              onValuesChange={setTagFilters}
              allowCustomValues={false}
              id="Tag"
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="exclude-tag-filter">
              {t('advanced-search:exclude-tags')}
            </Label>
            <MultiFilterItemSelector
              placeholder={t('advanced-search:search-exclude-tags')}
              values={excludeTagFilters}
              candidates={availableTags.map((tag) => ({
                label: tag,
                value: tag,
              }))}
              onValuesChange={setExcludeTagFilters}
              allowCustomValues={false}
              id="ExcludeTag"
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="folder-filter">{t('general:folders')}</Label>
            <MultiFilterItemSelector
              placeholder={t('advanced-search:search-folders')}
              values={folderFilters}
              candidates={folders.map((f) => ({
                label: f.name,
                value: f.name,
              }))}
              onValuesChange={setFolderFilters}
              allowCustomValues={false}
              id="Folder"
            />
          </div>
          <div className="space-y-2">
            <Label>{t('advanced-search:platform')}</Label>
            <div className="flex flex-wrap gap-2">
              {PLATFORM_OPTIONS.map((opt) => {
                const active = platformFilters.includes(opt.value);
                return (
                  <Button
                    key={opt.value}
                    type="button"
                    size="sm"
                    variant={active ? 'default' : 'outline'}
                    onClick={() => togglePlatform(opt.value)}
                  >
                    {opt.label}
                  </Button>
                );
              })}
            </div>
          </div>
          <div className="space-y-2">
            <Label>{t('advanced-search:capacity')}</Label>
            <div className="flex items-center gap-2">
              <Input
                type="number"
                min={0}
                max={maxCapacity ?? undefined}
                value={minCapacity ?? ''}
                onChange={(e) =>
                  setMinCapacity(parseCapacityInput(e.target.value))
                }
                onBlur={() => {
                  if (
                    minCapacity !== null &&
                    maxCapacity !== null &&
                    minCapacity > maxCapacity
                  ) {
                    setMinCapacity(maxCapacity);
                  }
                }}
                placeholder={t('advanced-search:min-capacity')}
              />
              <span className="text-muted-foreground text-sm">–</span>
              <Input
                type="number"
                min={minCapacity ?? 0}
                value={maxCapacity ?? ''}
                onChange={(e) =>
                  setMaxCapacity(parseCapacityInput(e.target.value))
                }
                onBlur={() => {
                  if (
                    minCapacity !== null &&
                    maxCapacity !== null &&
                    maxCapacity < minCapacity
                  ) {
                    setMaxCapacity(minCapacity);
                  }
                }}
                placeholder={t('advanced-search:max-capacity')}
              />
            </div>
          </div>
          <div className="space-y-2">
            <Label>{t('advanced-search:publication-date')}</Label>
            <div className="flex items-center gap-2">
              <DatePicker
                value={publicationDateFrom}
                onChange={setPublicationDateFrom}
                maxDate={publicationDateTo || undefined}
                align="start"
                side="top"
              />
              <span className="text-muted-foreground text-sm">–</span>
              <DatePicker
                value={publicationDateTo}
                onChange={setPublicationDateTo}
                minDate={publicationDateFrom || undefined}
                align="end"
                side="top"
              />
            </div>
          </div>
          <div className="space-y-2">
            <Label>{t('advanced-search:last-updated')}</Label>
            <div className="flex items-center gap-2">
              <DatePicker
                value={lastUpdatedFrom}
                onChange={setLastUpdatedFrom}
                maxDate={lastUpdatedTo || undefined}
                align="start"
                side="top"
              />
              <span className="text-muted-foreground text-sm">–</span>
              <DatePicker
                value={lastUpdatedTo}
                onChange={setLastUpdatedTo}
                minDate={lastUpdatedFrom || undefined}
                align="end"
                side="top"
              />
            </div>
          </div>
          <div className="space-y-2">
            <Label htmlFor="memo-text-filter">{t('general:memo')}</Label>
            <Input
              value={memoTextFilter}
              onChange={(e) => setMemoTextFilter(e.target.value)}
              placeholder={t('advanced-search:search-memo-text')}
            />
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={handleClearAll}>
            {t('general:clear-all')}
          </Button>
          <Button onClick={onClose}>
            {t('advanced-search:apply-filters')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
