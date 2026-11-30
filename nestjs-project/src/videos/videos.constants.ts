export const MAX_UPLOAD_SIZE_BYTES = 10 * 1024 * 1024 * 1024; // 10GB

export const PROCESS_VIDEO_JOB = 'process-video';

export interface ProcessVideoJobPayload {
  videoId: string;
}
