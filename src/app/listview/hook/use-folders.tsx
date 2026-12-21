import useSWR, { mutate } from 'swr';
import { commands, FolderData } from '@/lib/bindings';
import { toast } from 'sonner';
import { error as logError } from '@tauri-apps/plugin-log';
import { useLocalization } from '../../../hooks/use-localization';
import { usePathname, useRouter } from 'next/navigation';
import { usePopupStore } from './usePopups/store';
import { useWorldsStore } from './use-worlds';

const EMPTY_FOLDERS: FolderData[] = [];

const fetchFolders = async (): Promise<FolderData[]> => {
  const result = await commands.getFolders();
  if (result.status === 'ok') return result.data;
  throw new Error(result.error);
};

const createFolderCommand = async (name: string) => {
  return await commands.createFolder(name);
};

const deleteFolderCommand = async (name: string) => {
  return await commands.deleteFolder(name);
};

const renameFolderCommand = async (oldName: string, newName: string) => {
  return await commands.renameFolder(oldName, newName);
};

const moveFolderCommand = async (
  folderName: string,
  destinationIndex: number,
) => {
  return await commands.moveFolder(folderName, destinationIndex);
};

export function useFolders() {
  const { t } = useLocalization();

  const router = useRouter();

  const setPopup = usePopupStore((state) => state.setPopup);

  const {
    data: folders = EMPTY_FOLDERS,
    error,
    isLoading,
    mutate: refresh,
  } = useSWR<FolderData[]>('folders', fetchFolders, {
    revalidateOnFocus: true,
    revalidateOnReconnect: true,
    errorRetryCount: 3,
    errorRetryInterval: 2000,
  });

  const createFolder = async (name: string): Promise<void> => {
    const result = await createFolderCommand(name);
    if (result.status !== 'ok') {
      toast(t('general:error-title'), {
        description: t('listview-page:error-create-folder'),
      });
      throw new Error(result.error);
    } else {
      toast(t('listview-page:folder-created-title'), {
        description: t('listview-page:folder-created-description', name),
        duration: 2000,
      });
    }
    mutate('folders');
  };

  const deleteFolder = async (name: string): Promise<void> => {
    const originalIndex = folders.findIndex((f) => f.name === name);
    let savedWorldIds: string[] = [];
    try {
      const worldsRes = await commands.getWorlds(name);
      if (worldsRes.status === 'ok') {
        savedWorldIds = worldsRes.data.map((w) => w.worldId);
      }
    } catch {
      const cachedWorlds = useWorldsStore.getState().byKey[name]?.worlds;
      if (cachedWorlds) {
        savedWorldIds = cachedWorlds.map((w) => w.worldId);
      }
    }

    const wasViewingDeletedFolder =
      typeof window !== 'undefined' &&
      new URLSearchParams(window.location.search).get('folderName') === name;

    const result = await deleteFolderCommand(name);
    if (result.status !== 'ok') {
      toast(t('general:error-title'), {
        description: t('listview-page:error-delete-folder'),
      });
      throw new Error(result.error);
    } else {
      if (wasViewingDeletedFolder) {
        router.replace('/listview/folders/special/all');
      }
      let undoStarted = false;
      toast(t('listview-page:folder-deleted-title'), {
        description: t('listview-page:folder-deleted-description', name),
        duration: 5000,
        action: {
          label: t('listview-page:undo-button'),
          onClick: async () => {
            if (undoStarted) return;
            undoStarted = true;
            try {
              const createRes = await createFolderCommand(name);
              if (createRes.status !== 'ok') throw new Error(createRes.error);
              const restoredName = createRes.data;

              if (savedWorldIds.length > 0) {
                const addRes = await commands.addWorldsToFolder(
                  restoredName,
                  savedWorldIds,
                );
                if (addRes.status !== 'ok') throw new Error(addRes.error);
              }
              if (originalIndex >= 0) {
                const foldersRes = await commands.getFolders();
                if (foldersRes.status === 'ok' && foldersRes.data.length > 0) {
                  const targetIndex = Math.min(
                    originalIndex,
                    foldersRes.data.length - 1,
                  );
                  await moveFolderCommand(restoredName, targetIndex);
                }
              }
              await refresh();
              useWorldsStore
                .getState()
                .load(restoredName, { force: true })
                .catch(() => {});
              if (wasViewingDeletedFolder) {
                router.push(
                  `/listview/folders/userFolder?folderName=${encodeURIComponent(restoredName)}`,
                );
              }
              toast(t('listview-page:restored-title'), {
                description: t(
                  'listview-page:folder-created-description',
                  restoredName,
                ),
              });
            } catch (e) {
              undoStarted = false;
              logError(`Failed to restore deleted folder: ${e}`);
              toast(t('general:error-title'), {
                description: t('listview-page:error-create-folder'),
              });
            }
          },
        },
      });
    }
    mutate('folders');
  };

  const renameFolder = async (
    oldName: string,
    newName: string,
  ): Promise<void> => {
    if (!newName || newName === oldName) {
      return;
    }
    const result = await renameFolderCommand(oldName, newName);
    if (result.status !== 'ok') {
      toast(t('general:error-title'), {
        description: t('listview-page:error-rename-folder'),
      });
      throw new Error(result.error);
    } else {
      toast(t('listview-page:folder-renamed-title'), {
        description: t('listview-page:folder-renamed-description', newName),
        duration: 2000,
      });
    }
    mutate('folders');
  };

  const moveFolder = async (
    folderName: string,
    destinationIndex: number,
  ): Promise<void> => {
    try {
      const result = await moveFolderCommand(folderName, destinationIndex);
      if (result.status !== 'ok') throw new Error(result.error);
      await refresh();
    } catch (e) {
      toast(t('general:error-title'), {
        description: t('listview-page:error-move-folder'),
      });
      await refresh();
      throw e;
    }
  };

  const importFolder = async (UUID: string) => {
    const loadingToastId = toast.info(t('listview-page:importing-folder'), {
      duration: Infinity,
    });
    try {
      const result = await commands.downloadFolder(UUID);
      if (result.status === 'ok') {
        const folderName = result.data[0];
        const hiddenWorlds = result.data[1];
        await refresh();
        router.push(
          `/listview/folders/userFolder?folderName=${encodeURIComponent(folderName)}`,
        );
        if (hiddenWorlds.length > 0) {
          setPopup('showImportedFolderContainsHidden', hiddenWorlds);
        }
        toast.success(t('listview-page:folder-imported-title'), {
          description: t(
            'listview-page:folder-imported-description',
            result.data[0],
          ),
        });
      } else {
        toast.error(t('general:error-title'), {
          description: t('listview-page:error-import-folder'),
        });
      }
    } catch (e) {
      logError(`Failed to import folder: ${e}`);
      toast.error(t('general:error-title'), {
        description: t('listview-page:error-import-folder'),
      });
    } finally {
      toast.dismiss(loadingToastId);
    }
  };

  return {
    folders,
    error,
    isLoading,
    refresh,
    createFolder,
    deleteFolder,
    renameFolder,
    moveFolder,
    importFolder,
  };
}
