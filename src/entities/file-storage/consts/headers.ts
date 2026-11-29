export const FILE_STORAGE_AUTH_HEADERS = {
  apiKey: 'x-cargo-api-key',
  appName: 'x-cargo-app-name'
} as const;

export const FILE_STORAGE_UPLOAD_HEADERS = {
  fileName: 'file-name',
  fileType: 'file-type',
  contentLength: 'content-length'
} as const;
