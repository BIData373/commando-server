export const FILE_STORAGE_ROUTES = {
  upload: '/files/:folder',
  download: '/fsEntries/:key/stream',
  patchEntries: '/fsEntries'
} as const;
