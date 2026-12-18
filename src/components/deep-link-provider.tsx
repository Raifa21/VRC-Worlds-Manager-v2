'use client';

import { useEffect, useRef } from 'react';
import { onOpenUrl } from '@tauri-apps/plugin-deep-link';
import { info } from '@tauri-apps/plugin-log';
import { useFolders } from '@/app/listview/hook/use-folders';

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
      const unlisten = await onOpenUrl((urls) => {
        info(`[DeepLink] Received: ${urls}`);
        const importRegex =
          /vrc-worlds-manager:\/\/vrcwm\.raifaworks\.com\/folder\/import\/([a-zA-Z0-9-]+)/;
        const match = urls[0]?.match(importRegex);
        if (match && match[1]) {
          const uuid = match[1];
          if (inFlightImportsRef.current.has(uuid)) {
            info(`[DeepLink] Ignoring duplicate in-flight import for ${uuid}`);
            return;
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
    })();

    return () => {
      cancelled = true;
      if (unsubscribe) unsubscribe();
    };
  }, []);

  return <>{children}</>;
};
