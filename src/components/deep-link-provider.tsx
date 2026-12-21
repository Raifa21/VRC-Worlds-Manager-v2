'use client';

import { useEffect, useRef } from 'react';
import { onOpenUrl } from '@tauri-apps/plugin-deep-link';
import { error as logError, info } from '@tauri-apps/plugin-log';
import { useFolders } from '@/app/listview/hook/use-folders';

const IMPORT_REGEX =
  /vrc-worlds-manager:\/\/vrcwm\.raifaworks\.com\/folder\/import\/([a-zA-Z0-9-]+)/;

export const DeepLinkProvider = ({
  children,
}: {
  children: React.ReactNode;
}) => {
  const { importFolder } = useFolders();
  const importFolderRef = useRef(importFolder);
  importFolderRef.current = importFolder;
  const inFlightImportsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    let cancelled = false;
    let unsubscribe: (() => void) | undefined;

    (async () => {
      try {
        const unlisten = await onOpenUrl((urls) => {
          info(`[DeepLink] Received: ${urls}`);
          for (const url of urls) {
            const match = url.match(IMPORT_REGEX);
            if (!match?.[1]) continue;

            const uuid = match[1];
            if (inFlightImportsRef.current.has(uuid)) {
              info(
                `[DeepLink] Ignoring duplicate in-flight import for ${uuid}`,
              );
              continue;
            }
            inFlightImportsRef.current.add(uuid);
            Promise.resolve(importFolderRef.current(uuid)).finally(() => {
              inFlightImportsRef.current.delete(uuid);
            });
          }
        });

        if (cancelled) {
          unlisten();
        } else {
          unsubscribe = unlisten;
        }
      } catch (e) {
        logError(`[DeepLink] Failed to register deep-link listener: ${e}`);
      }
    })();

    return () => {
      cancelled = true;
      if (unsubscribe) unsubscribe();
    };
  }, []);

  return <>{children}</>;
};
