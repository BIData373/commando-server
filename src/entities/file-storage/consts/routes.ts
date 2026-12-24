export const FILE_STORAGE_ROUTES = {
  createFolder: '/folders/:parentFolder',
  getFolder: '/folders/:id',
  upload: '/files/:folder',
  download: '/fsEntries/:key/stream',
  patchEntries: '/fsEntries'
} as const;
