export type VideoRole = "doctor" | "patient";
export type VideoRoom = { name: string; nbf: number; exp: number };

export interface VideoProvider {
  createAccess(
    room: VideoRoom,
    role: VideoRole,
  ): Promise<{ iframeUrl: string }>;
}
