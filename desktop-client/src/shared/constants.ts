export const IPC_CHANNELS = {
  GET_VIDEO_METADATA: 'get-video-metadata',
  READ_FILE: 'read-file',
  OPEN_FILE_DIALOG: 'open-file-dialog',
  SAVE_FILE: 'save-file',
  GET_APP_CONFIG: 'get-app-config',
  SET_APP_CONFIG: 'set-app-config',
  GET_THUMBNAIL: 'get-thumbnail',
  GET_AUDIO_BUFFER: 'get-audio-buffer'
} as const

export const DEFAULT_CONFIG = {
  backendUrl: 'http://localhost:8080'
}
