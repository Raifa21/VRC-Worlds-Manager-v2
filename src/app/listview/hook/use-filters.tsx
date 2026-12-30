import { commands, Platform, WorldDisplayData } from '@/lib/bindings';
import { create } from 'zustand';
import { useEffect, useMemo, useRef, useState } from 'react';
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

// Cached collator avoids re-instantiating locale collation tables on every comparison
const baseCollator = new Intl.Collator(undefined, { sensitivity: 'base' });

type IndexedWorld = {
  world: WorldDisplayData;
  nameLower: string;
  authorLower: string;
  nameRomaji: string;
  authorRomaji: string;
  tagsLower: Set<string>;
  foldersLower: Set<string>;
  publicationDateSlice: string;
  lastUpdatedSlice: string;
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

const arraysEqual = (a: string[], b: string[]) =>
  a.length === b.length && a.every((v, i) => v === b[i]);

function fallbackSortWorlds(
  worlds: WorldDisplayData[],
  sortField: SortField,
  sortDirection: 'asc' | 'desc',
): WorldDisplayData[] {
  const dirFactor = sortDirection === 'asc' ? 1 : -1;
  return worlds.slice().sort((a, b) => {
    const av = getSortValue(a, sortField);
    const bv = getSortValue(b, sortField);
    if (av == null && bv == null) return 0;
    if (av == null) return 1;
    if (bv == null) return -1;
    if (typeof av === 'number' && typeof bv === 'number') {
      return (av - bv) * dirFactor;
    }
    return baseCollator.compare(String(av), String(bv)) * dirFactor;
  });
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
  const sortSeqRef = useRef(0);
  const memoSeqRef = useRef(0);
  // Ensure we only attempt the backend tag fallback once per hook lifetime
  const tagsFallbackTriedRef = useRef(false);
  const sortPreferencesLoadedRef = useRef(false);

  const [sortedState, setSortedState] = useState<{
    source: WorldDisplayData[];
    sortField: SortField;
    sortDirection: 'asc' | 'desc';
    sorted: WorldDisplayData[];
  }>({ source: [], sortField, sortDirection, sorted: [] });
  const [memoIdSet, setMemoIdSet] = useState<Set<string> | null>(null);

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

  // 1. Sort ONCE when worlds / sortField / sortDirection change.
  // Filtering preserves relative order, so typing or toggling filters never re-sorts over IPC.
  useEffect(() => {
    let cancelled = false;
    const seq = ++sortSeqRef.current;

    if (worlds.length === 0) {
      setSortedState({ source: worlds, sortField, sortDirection, sorted: [] });
      setIsFiltering(false);
      return;
    }

    // Only show loading skeleton when switching to a new worlds array; keep grid mounted on in-place re-sort
    if (lastProcessedWorldsRef.current !== worlds) {
      setIsFiltering(true);
    }

    (async () => {
      let nextSorted: WorldDisplayData[];
      try {
        const sortRes = await commands.sortWorldsDisplay(
          worlds,
          sortField,
          sortDirection,
        );
        if (sortRes.status === 'ok') {
          nextSorted = sortRes.data;
        } else {
          error(`[useWorldFilters] Backend sort failed: ${sortRes.error}`);
          nextSorted = fallbackSortWorlds(worlds, sortField, sortDirection);
        }
      } catch (e) {
        error(`[useWorldFilters] Exception during backend sort: ${e}`);
        nextSorted = fallbackSortWorlds(worlds, sortField, sortDirection);
      }

      if (!cancelled && seq === sortSeqRef.current) {
        setSortedState({
          source: worlds,
          sortField,
          sortDirection,
          sorted: nextSorted,
        });
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [worlds, sortField, sortDirection]);

  // 2. Precompute lowercase, wanakana romaji, Set, and date slice indices ONCE per sorted list
  const indexedWorlds = useMemo<IndexedWorld[]>(() => {
    return sortedState.sorted.map((world) => ({
      world,
      nameLower: world.name.toLowerCase(),
      authorLower: world.authorName.toLowerCase(),
      nameRomaji: toRomaji(world.name).toLowerCase(),
      authorRomaji: toRomaji(world.authorName).toLowerCase(),
      tagsLower: new Set((world.tags ?? []).map((tag) => tag.toLowerCase())),
      foldersLower: new Set((world.folders ?? []).map((f) => f.toLowerCase())),
      publicationDateSlice: world.publicationDate
        ? world.publicationDate.slice(0, 10)
        : '',
      lastUpdatedSlice: world.lastUpdated ? world.lastUpdated.slice(0, 10) : '',
    }));
  }, [sortedState.sorted]);

  // 3. Debounced memo text search — runs when memoTextFilter changes or worlds refresh while active
  useEffect(() => {
    const trimmed = memoTextFilter.trim();
    if (!trimmed) {
      setMemoIdSet(null);
      return;
    }

    let cancelled = false;
    const seq = ++memoSeqRef.current;
    const timer = setTimeout(async () => {
      try {
        const result = await commands.searchMemoText(trimmed);
        if (cancelled || seq !== memoSeqRef.current) return;
        if (result.status === 'ok') {
          setMemoIdSet(new Set(result.data));
        } else {
          setMemoIdSet(null);
          toast(t('general:error-title'), { description: result.error });
        }
      } catch (e) {
        if (cancelled || seq !== memoSeqRef.current) return;
        setMemoIdSet(null);
        error(`Error searching memo text: ${e}`);
        toast(t('general:error-title'), {
          description: t('listview-page:error-search-memo-text'),
        });
      }
    }, 150);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [memoTextFilter, worlds, t]);

  // 4. Synchronous O(N) filter + facet computation using precomputed indices
  useEffect(() => {
    // Wait until sortedState matches the current worlds array and active sort settings
    if (
      sortedState.source !== worlds ||
      sortedState.sortField !== sortField ||
      sortedState.sortDirection !== sortDirection
    ) {
      return;
    }

    let cancelled = false;
    const searchLower = searchQuery.trim().toLowerCase();
    const activeAuthor = authorFilter.trim().toLowerCase();
    const activeTagsRequired = tagFilters.map((tag) => {
      const lower = tag.toLowerCase();
      return lower.startsWith('custom:') ? lower : `author_tag_${lower}`;
    });
    const activeTagsExcluded = excludeTagFilters.map((tag) => {
      const lower = tag.toLowerCase();
      return lower.startsWith('custom:') ? lower : `author_tag_${lower}`;
    });
    const activeFoldersLower = folderFilters.map((f) => f.toLowerCase());

    const finalList: WorldDisplayData[] = [];
    const authorsSet = new Set<string>();
    const tagsSet = new Set<string>();

    for (const item of indexedWorlds) {
      if (
        searchLower &&
        !item.nameLower.includes(searchLower) &&
        !item.authorLower.includes(searchLower) &&
        !item.nameRomaji.includes(searchLower) &&
        !item.authorRomaji.includes(searchLower)
      ) {
        continue;
      }

      if (activeAuthor && item.authorLower !== activeAuthor) {
        continue;
      }

      if (
        activeTagsRequired.length > 0 &&
        !activeTagsRequired.every((tag) => item.tagsLower.has(tag))
      ) {
        continue;
      }

      if (
        activeTagsExcluded.length > 0 &&
        activeTagsExcluded.some((tag) => item.tagsLower.has(tag))
      ) {
        continue;
      }

      if (
        platformFilters.length > 0 &&
        !platformFilters.every((p) => item.world.platform.includes(p))
      ) {
        continue;
      }

      if (minCapacity !== null && item.world.capacity < minCapacity) {
        continue;
      }
      if (maxCapacity !== null && item.world.capacity > maxCapacity) {
        continue;
      }

      if (publicationDateFrom || publicationDateTo) {
        const pubDate = item.publicationDateSlice;
        if (!pubDate) {
          continue;
        }
        if (publicationDateFrom && pubDate < publicationDateFrom) {
          continue;
        }
        if (publicationDateTo && pubDate > publicationDateTo) {
          continue;
        }
      }

      if (lastUpdatedFrom || lastUpdatedTo) {
        const updatedDate = item.lastUpdatedSlice;
        if (!updatedDate) {
          continue;
        }
        if (lastUpdatedFrom && updatedDate < lastUpdatedFrom) {
          continue;
        }
        if (lastUpdatedTo && updatedDate > lastUpdatedTo) {
          continue;
        }
      }

      if (
        activeFoldersLower.length > 0 &&
        !activeFoldersLower.every((f) => item.foldersLower.has(f))
      ) {
        continue;
      }

      if (memoIdSet && !memoIdSet.has(item.world.worldId)) {
        continue;
      }

      finalList.push(item.world);
      authorsSet.add(item.world.authorName);
      if (item.world.tags) {
        for (const rawTag of item.world.tags) {
          const lower = rawTag.toLowerCase();
          if (lower.startsWith('author_tag_')) {
            tagsSet.add(rawTag.substring('author_tag_'.length));
          } else if (lower.startsWith('custom:')) {
            tagsSet.add(rawTag);
          }
        }
      }
    }

    const authorsArr = Array.from(authorsSet).sort(baseCollator.compare);
    const tagsArr = Array.from(tagsSet).sort(baseCollator.compare);

    const state = useWorldFiltersStore.getState();
    const worldsUnchanged =
      finalList.length === state.filteredWorlds.length &&
      finalList.every((w, i) => w === state.filteredWorlds[i]);
    if (!worldsUnchanged) {
      setFilteredWorlds(finalList);
    }
    if (!arraysEqual(authorsArr, state.availableAuthors)) {
      setAvailableAuthors(authorsArr);
    }
    if (!arraysEqual(tagsArr, state.availableTags)) {
      setAvailableTags(tagsArr);
    }

    lastProcessedWorldsRef.current = sortedState.source;
    setIsFiltering(false);

    if (
      tagsArr.length === 0 &&
      finalList.length > 0 &&
      !tagsFallbackTriedRef.current
    ) {
      tagsFallbackTriedRef.current = true;
      commands
        .getTagsByCount()
        .then((fallbackRes) => {
          if (cancelled) return;
          if (fallbackRes.status === 'ok') {
            const fallbackTags = fallbackRes.data.map((raw) =>
              raw.toLowerCase().startsWith('author_tag_')
                ? raw.substring('author_tag_'.length)
                : raw,
            );
            if (fallbackTags.length > 0) {
              const merged = Array.from(new Set(fallbackTags)).sort(
                baseCollator.compare,
              );
              setAvailableTags(merged);
            }
          }
        })
        .catch((e) => {
          error(`[useWorldFilters] Exception in fallback getTagsByCount: ${e}`);
        });
    }

    return () => {
      cancelled = true;
    };
  }, [
    worlds,
    sortedState.source,
    sortedState.sortField,
    sortedState.sortDirection,
    sortField,
    sortDirection,
    indexedWorlds,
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
    memoIdSet,
    setFilteredWorlds,
    setAvailableAuthors,
    setAvailableTags,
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
