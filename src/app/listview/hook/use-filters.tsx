import { commands, Platform, WorldDisplayData } from '@/lib/bindings';
import { create } from 'zustand';
import { useEffect, useRef, useState } from 'react';
import { toRomaji } from 'wanakana';
import { error, info } from '@tauri-apps/plugin-log';
import { toast } from 'sonner';
import { useLocalization } from '@/hooks/use-localization';

export type SortField =
  | 'name'
  | 'authorName'
  | 'visits'
  | 'favorites'
  | 'capacity'
  | 'dateAdded'
  | 'lastUpdated'
  | 'publicationDate';

export const PLATFORM_OPTIONS: { value: Platform; label: string }[] = [
  { value: 'standalonewindows', label: 'PC' },
  { value: 'android', label: 'Quest (Android)' },
  { value: 'ios', label: 'iOS' },
];

export const PLATFORM_LABELS: Record<Platform, string> = {
  standalonewindows: 'PC',
  android: 'Quest',
  ios: 'iOS',
  unknownplatform: 'Unknown',
};

interface FilterState {
  sortField: SortField;
  sortDirection: 'asc' | 'desc';
  authorFilter: string;
  tagFilters: string[];
  excludeTagFilters: string[];
  folderFilters: string[];
  platformFilters: Platform[];
  minCapacity: number | null;
  maxCapacity: number | null;
  publicationDateFrom: string;
  publicationDateTo: string;
  lastUpdatedFrom: string;
  lastUpdatedTo: string;
  memoTextFilter: string;
  searchQuery: string;
  filteredWorlds: WorldDisplayData[];
  availableAuthors: string[];
  availableTags: string[];
  setSortField: (field: SortField) => void;
  setSortDirection: (dir: 'asc' | 'desc') => void;
  setAuthorFilter: (author: string) => void;
  setTagFilters: (tags: string[]) => void;
  setExcludeTagFilters: (tags: string[]) => void;
  setFolderFilters: (folders: string[]) => void;
  setPlatformFilters: (platforms: Platform[]) => void;
  setMinCapacity: (capacity: number | null) => void;
  setMaxCapacity: (capacity: number | null) => void;
  setPublicationDateFrom: (date: string) => void;
  setPublicationDateTo: (date: string) => void;
  setLastUpdatedFrom: (date: string) => void;
  setLastUpdatedTo: (date: string) => void;
  setMemoTextFilter: (memo: string) => void;
  setSearchQuery: (query: string) => void;
  setFilteredWorlds: (worlds: WorldDisplayData[]) => void;
  setAvailableAuthors: (authors: string[]) => void;
  setAvailableTags: (tags: string[]) => void;
  clearFilters: () => void;
}

export const useWorldFiltersStore = create<FilterState>((set) => ({
  sortField: 'dateAdded',
  sortDirection: 'desc',
  authorFilter: '',
  tagFilters: [],
  excludeTagFilters: [],
  folderFilters: [],
  platformFilters: [],
  minCapacity: null,
  maxCapacity: null,
  publicationDateFrom: '',
  publicationDateTo: '',
  lastUpdatedFrom: '',
  lastUpdatedTo: '',
  memoTextFilter: '',
  searchQuery: '',
  filteredWorlds: [],
  availableAuthors: [],
  availableTags: [],
  setSortField: (field) =>
    set((state) => {
      const newDirection = getDefaultDirection(field);
      // Save to backend
      commands.setSortPreferences(field, newDirection).catch((e) => {
        error(`Failed to save sort preferences: ${e}`);
      });
      return {
        sortField: field,
        sortDirection: newDirection,
      };
    }),
  setSortDirection: (dir) => {
    set((state) => {
      // Save to backend
      commands.setSortPreferences(state.sortField, dir).catch((e) => {
        error(`Failed to save sort preferences: ${e}`);
      });
      return { sortDirection: dir };
    });
  },
  setAuthorFilter: (author) => set({ authorFilter: author }),
  setTagFilters: (tags) => set({ tagFilters: tags }),
  setExcludeTagFilters: (tags) => set({ excludeTagFilters: tags }),
  setFolderFilters: (folders) => set({ folderFilters: folders }),
  setPlatformFilters: (platforms) => set({ platformFilters: platforms }),
  setMinCapacity: (capacity) => set({ minCapacity: capacity }),
  setMaxCapacity: (capacity) => set({ maxCapacity: capacity }),
  setPublicationDateFrom: (date) => set({ publicationDateFrom: date }),
  setPublicationDateTo: (date) => set({ publicationDateTo: date }),
  setLastUpdatedFrom: (date) => set({ lastUpdatedFrom: date }),
  setLastUpdatedTo: (date) => set({ lastUpdatedTo: date }),
  setMemoTextFilter: (memo) => set({ memoTextFilter: memo }),
  setSearchQuery: (query) => set({ searchQuery: query }),
  setFilteredWorlds: (worlds) => set({ filteredWorlds: worlds }),
  setAvailableAuthors: (authors) => set({ availableAuthors: authors }),
  setAvailableTags: (tags) => set({ availableTags: tags }),
  clearFilters: () =>
    set({
      authorFilter: '',
      tagFilters: [],
      excludeTagFilters: [],
      folderFilters: [],
      platformFilters: [],
      minCapacity: null,
      maxCapacity: null,
      publicationDateFrom: '',
      publicationDateTo: '',
      lastUpdatedFrom: '',
      lastUpdatedTo: '',
      memoTextFilter: '',
      searchQuery: '',
    }),
}));

export function getDefaultDirection(field: SortField): 'asc' | 'desc' {
  switch (field) {
    case 'visits':
    case 'favorites':
    case 'capacity':
    case 'dateAdded':
    case 'lastUpdated':
    case 'publicationDate':
      return 'desc';
    default:
      return 'asc';
  }
}

// Hook to sync worlds and filters
export function useWorldFilters(worlds: WorldDisplayData[]) {
  const {
    sortField,
    setSortField,
    sortDirection,
    setSortDirection,
    authorFilter,
    setAuthorFilter,
    tagFilters,
    setTagFilters,
    excludeTagFilters,
    setExcludeTagFilters,
    folderFilters,
    setFolderFilters,
    platformFilters,
    setPlatformFilters,
    minCapacity,
    setMinCapacity,
    maxCapacity,
    setMaxCapacity,
    publicationDateFrom,
    setPublicationDateFrom,
    publicationDateTo,
    setPublicationDateTo,
    lastUpdatedFrom,
    setLastUpdatedFrom,
    lastUpdatedTo,
    setLastUpdatedTo,
    memoTextFilter,
    setMemoTextFilter,
    clearFilters,
    filteredWorlds,
    setFilteredWorlds,
    searchQuery,
    setSearchQuery,
    availableAuthors,
    availableTags,
    setAvailableAuthors,
    setAvailableTags,
  } = useWorldFiltersStore();

  const { t } = useLocalization();
  const [isFiltering, setIsFiltering] = useState(false);
  const lastProcessedWorldsRef = useRef<WorldDisplayData[] | null>(null);
  const requestSeq = useRef(0);
  // Ensure we only attempt the backend tag fallback once per hook lifetime
  const tagsFallbackTriedRef = useRef(false);
  const sortPreferencesLoadedRef = useRef(false);

  // Load sort preferences from backend on mount
  useEffect(() => {
    if (!sortPreferencesLoadedRef.current) {
      sortPreferencesLoadedRef.current = true;
      commands
        .getSortPreferences()
        .then((result) => {
          if (result.status === 'ok') {
            const [field, direction] = result.data;
            useWorldFiltersStore.setState({
              sortField: field as SortField,
              sortDirection: direction as 'asc' | 'desc',
            });
            info(
              `[useWorldFilters] Loaded sort preferences: field=${field} direction=${direction}`,
            );
          }
        })
        .catch((e) => {
          error(`Failed to load sort preferences: ${e}`);
        });
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    const seq = ++requestSeq.current;

    const normalize = (s: string) => s.toLowerCase();
    const searchLower = searchQuery.trim().toLowerCase();
    const activeAuthor = authorFilter.trim().toLowerCase();
    const activeTagsLower = tagFilters.map((t) => t.toLowerCase());
    const activeExcludeTagsLower = excludeTagFilters.map((t) =>
      t.toLowerCase(),
    );
    const activeFoldersLower = folderFilters.map((f) => f.toLowerCase());
    const hasMemoFilter = memoTextFilter.trim().length > 0;

    const rejectCounters = { text: 0, author: 0, tag: 0, folder: 0 };

    function passesSyncFilters(world: WorldDisplayData): boolean {
      // Text search (name / authorName + romaji variants)
      const textOk =
        !searchLower ||
        normalize(world.name).includes(searchLower) ||
        normalize(world.authorName).includes(searchLower) ||
        normalize(toRomaji(world.name)).includes(searchLower) ||
        normalize(toRomaji(world.authorName)).includes(searchLower);

      if (!textOk) {
        rejectCounters.text++;
        return false;
      }

      if (activeAuthor && normalize(world.authorName) !== activeAuthor) {
        rejectCounters.author++;
        return false;
      }

      if (activeTagsLower.length > 0) {
        if (!world.tags || world.tags.length === 0) {
          rejectCounters.tag++;
          return false;
        }
        const worldTagsLower = world.tags.map((wt) => wt.toLowerCase());
        const allTagsFound = activeTagsLower.every((tag) => {
          if (tag.startsWith('custom:')) {
            return worldTagsLower.some((wTag) => wTag === tag);
          }

          const prefixed = `author_tag_${tag}`;
          return worldTagsLower.some((wTag) => wTag === prefixed.toLowerCase());
        });
        if (!allTagsFound) {
          rejectCounters.tag++;
          return false;
        }
      }

      if (activeExcludeTagsLower.length > 0 && world.tags?.length) {
        const worldTagsLower = world.tags.map((wt) => wt.toLowerCase());
        const hasExcludedTag = activeExcludeTagsLower.some((tag) => {
          if (tag.startsWith('custom:')) {
            return worldTagsLower.some((wTag) => wTag === tag);
          }
          const prefixed = `author_tag_${tag}`;
          return worldTagsLower.some((wTag) => wTag === prefixed);
        });
        if (hasExcludedTag) {
          rejectCounters.tag++;
          return false;
        }
      }

      if (platformFilters.length > 0) {
        const matchesAllPlatforms = platformFilters.every((p) =>
          world.platform.includes(p),
        );
        if (!matchesAllPlatforms) {
          return false;
        }
      }

      if (minCapacity !== null && world.capacity < minCapacity) {
        return false;
      }
      if (maxCapacity !== null && world.capacity > maxCapacity) {
        return false;
      }

      if (publicationDateFrom || publicationDateTo) {
        const pubDate = world.publicationDate
          ? world.publicationDate.slice(0, 10)
          : '';
        if (!pubDate) {
          return false;
        }
        if (publicationDateFrom && pubDate < publicationDateFrom) {
          return false;
        }
        if (publicationDateTo && pubDate > publicationDateTo) {
          return false;
        }
      }

      if (lastUpdatedFrom || lastUpdatedTo) {
        const updatedDate = world.lastUpdated
          ? world.lastUpdated.slice(0, 10)
          : '';
        if (!updatedDate) {
          return false;
        }
        if (lastUpdatedFrom && updatedDate < lastUpdatedFrom) {
          return false;
        }
        if (lastUpdatedTo && updatedDate > lastUpdatedTo) {
          return false;
        }
      }

      if (activeFoldersLower.length > 0) {
        const worldFoldersLower = world.folders.map((f) => f.toLowerCase());
        const allFoldersFound = activeFoldersLower.every((folder) =>
          worldFoldersLower.some((wf) => wf === folder),
        );
        if (!allFoldersFound) {
          rejectCounters.folder++;
          return false;
        }
      }

      return true;
    }

    async function run() {
      // Short-circuit empty input synchronously to avoid stale filteredWorlds and pointless IPC sorting
      if (worlds.length === 0) {
        const state = useWorldFiltersStore.getState();
        if (state.filteredWorlds.length > 0) setFilteredWorlds([]);
        if (state.availableAuthors.length > 0) setAvailableAuthors([]);
        if (state.availableTags.length > 0) setAvailableTags([]);
        lastProcessedWorldsRef.current = worlds;
        setIsFiltering(false);
        return;
      }

      setIsFiltering(true);

      // 1. Apply synchronous filters
      const intermediate = worlds.filter(passesSyncFilters);
      if (
        authorFilter === '' &&
        tagFilters.length === 0 &&
        folderFilters.length === 0 &&
        memoTextFilter === '' &&
        searchQuery === ''
      ) {
      }

      // 2. Memo text filtering (async)
      let memoIdSet: Set<string> | null = null;
      if (hasMemoFilter) {
        try {
          const result = await commands.searchMemoText(memoTextFilter);
          if (result.status === 'ok') {
            memoIdSet = new Set(result.data);
          } else {
            toast(t('general:error-title'), { description: result.error });
          }
        } catch (e) {
          error(`Error searching memo text: ${e}`);
          toast(t('general:error-title'), {
            description: t('listview-page:error-search-memo-text'),
          });
        }
      }

      let finalList = intermediate.filter(
        (w) => !memoIdSet || memoIdSet.has(w.worldId),
      );
      if (hasMemoFilter) {
        info(
          `[useWorldFilters] Memo filter applied memoIds=${memoIdSet ? memoIdSet.size : 0} afterMemo=${finalList.length}`,
        );
      }

      // 3. Sorting (delegated to backend for consistency)
      const fallbackSort = () => {
        const dirFactor = sortDirection === 'asc' ? 1 : -1;
        return finalList.slice().sort((a, b) => {
          const av = getSortValue(a, sortField);
          const bv = getSortValue(b, sortField);
          if (av == null && bv == null) return 0;
          if (av == null) return 1;
          if (bv == null) return -1;
          if (typeof av === 'number' && typeof bv === 'number') {
            return (av - bv) * dirFactor;
          }
          return (
            String(av).localeCompare(String(bv), undefined, {
              sensitivity: 'base',
            }) * dirFactor
          );
        });
      };

      let sortedList: WorldDisplayData[];
      try {
        const sortRes = await commands.sortWorldsDisplay(
          finalList,
          sortField,
          sortDirection,
        );
        if (sortRes.status === 'ok') {
          sortedList = sortRes.data;
        } else {
          error(`[useWorldFilters] Backend sort failed: ${sortRes.error}`);
          sortedList = fallbackSort();
        }
      } catch (e) {
        error(`[useWorldFilters] Exception during backend sort: ${e}`);
        sortedList = fallbackSort();
      }
      finalList = sortedList;

      // 4. Facets (authors & tags) based on finalList
      const authorsSet = new Set<string>();
      const tagsSet = new Set<string>();
      for (const w of finalList) {
        authorsSet.add(w.authorName);
        if (w.tags) {
          for (const rawTag of w.tags) {
            const lower = rawTag.toLowerCase();
            if (lower.startsWith('author_tag_')) {
              tagsSet.add(rawTag.substring('author_tag_'.length));
            } else if (lower.startsWith('custom:')) {
              tagsSet.add(rawTag);
            }
          }
        }
      }
      const authorsArr = Array.from(authorsSet).sort((a, b) =>
        a.localeCompare(b, undefined, { sensitivity: 'base' }),
      );
      let tagsArr = Array.from(tagsSet).sort((a, b) =>
        a.localeCompare(b, undefined, { sensitivity: 'base' }),
      );
      if (tagsArr.length === 0 && finalList.length > 0) {
        if (!tagsFallbackTriedRef.current) {
          tagsFallbackTriedRef.current = true;
          try {
            const fallbackRes = await commands.getTagsByCount();
            if (fallbackRes.status === 'ok') {
              const fallbackTags = fallbackRes.data.map((raw) =>
                raw.toLowerCase().startsWith('author_tag_')
                  ? raw.substring('author_tag_'.length)
                  : raw,
              );
              if (fallbackTags.length > 0) {
                const merged = new Set<string>([...fallbackTags]);
                tagsArr = Array.from(merged).sort((a, b) =>
                  a.localeCompare(b, undefined, { sensitivity: 'base' }),
                );
              } else {
                info('[useWorldFilters] Fallback returned empty tag list');
              }
            } else {
              error(
                `[useWorldFilters] Fallback getTagsByCount error=${fallbackRes.error}`,
              );
            }
          } catch (e) {
            error(
              `[useWorldFilters] Exception in fallback getTagsByCount: ${e}`,
            );
          }
        }
      }
      // info(
      //   `[useWorldFilters] Facet final authors=${authorsArr.length} tags=${tagsArr.length}`,
      // );

      // 5. Commit if still latest & not cancelled (avoid redundant updates)
      if (!cancelled && seq === requestSeq.current) {
        const state = useWorldFiltersStore.getState();
        const arraysEqual = (a: any[], b: any[]) =>
          a.length === b.length && a.every((v, i) => v === b[i]);
        if (
          !arraysEqual(
            finalList.map((w) => w.worldId),
            state.filteredWorlds.map((w) => w.worldId),
          )
        ) {
          info(
            `[useWorldFilters] Updating filteredWorlds newLength=${finalList.length}`,
          );
          setFilteredWorlds(finalList);
        }
        if (!arraysEqual(authorsArr, state.availableAuthors)) {
          setAvailableAuthors(authorsArr);
        }
        if (!arraysEqual(tagsArr, state.availableTags)) {
          setAvailableTags(tagsArr);
        }
        lastProcessedWorldsRef.current = worlds;
        setIsFiltering(false);
      }
    }

    run();
    return () => {
      cancelled = true;
    };
  }, [
    worlds,
    searchQuery,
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
    sortField,
    sortDirection,
    setFilteredWorlds,
    setAvailableAuthors,
    setAvailableTags,
    t,
  ]);

  return {
    sortField,
    setSortField,
    sortDirection,
    setSortDirection,
    authorFilter,
    setAuthorFilter,
    tagFilters,
    setTagFilters,
    excludeTagFilters,
    setExcludeTagFilters,
    folderFilters,
    setFolderFilters,
    platformFilters,
    setPlatformFilters,
    minCapacity,
    setMinCapacity,
    maxCapacity,
    setMaxCapacity,
    publicationDateFrom,
    setPublicationDateFrom,
    publicationDateTo,
    setPublicationDateTo,
    lastUpdatedFrom,
    setLastUpdatedFrom,
    lastUpdatedTo,
    setLastUpdatedTo,
    memoTextFilter,
    setMemoTextFilter,
    clearFilters,
    filteredWorlds,
    isFiltering:
      isFiltering ||
      (worlds.length > 0 && lastProcessedWorldsRef.current !== worlds),
    searchQuery,
    setSearchQuery,
    availableAuthors,
    availableTags,
  };
}

// Helper to extract value for sorting
function getSortValue(world: WorldDisplayData, field: SortField): any {
  switch (field) {
    case 'name':
      return world.name;
    case 'authorName':
      return world.authorName;
    case 'visits':
      return world.visits;
    case 'favorites':
      return world.favorites;
    case 'capacity':
      return world.capacity;
    case 'dateAdded':
      return world.dateAdded;
    case 'lastUpdated':
      return world.lastUpdated;
    case 'publicationDate':
      return world.publicationDate ?? null;
    default:
      return undefined;
  }
}
