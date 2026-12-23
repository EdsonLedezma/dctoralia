import { z } from "zod";
import type { VideoProvider } from "./provider";

const roomResponse = z.object({
  name: z.string(),
  privacy: z.literal("private"),
  url: z.string().url(),
});
const tokenResponse = z.object({ token: z.string().min(1) });

export function dailyVideoProvider(
  apiKey: string,
  request = fetch,
): VideoProvider {
  function call(path: string, payload?: object) {
    return request("https://api.daily.co/v1/" + path, {
      method: payload ? "POST" : "GET",
      headers: {
        Authorization: "Bearer " + apiKey,
        "Content-Type": "application/json",
      },
      body: payload ? JSON.stringify(payload) : undefined,
      cache: "no-store",
      signal: AbortSignal.timeout(8_000),
      redirect: "error",
    });
  }

  return {
    async createAccess({ name, nbf, exp }, role) {
      const path = "rooms/" + encodeURIComponent(name);
      let response = await call(path);
      if (response.status === 404) {
        response = await call("rooms", {
          name,
          privacy: "private",
          properties: {
            nbf,
            exp,
            eject_at_room_exp: true,
            enable_prejoin_ui: true,
            enable_knocking: false,
            enable_chat: false,
            enable_screenshare: false,
            enable_recording: [],
            enable_live_captions_ui: false,
            enable_transcription_storage: false,
            max_participants: 2,
            enforce_unique_user_ids: true,
            lang: "es",
          },
        });
        // Daily can return 400 when the other participant creates the room first.
        if (response.status === 400 || response.status === 409)
          response = await call(path);
      }

      if (!response.ok) throw new Error("Video room unavailable");
      const room = roomResponse.parse(await response.json());
      const url = new URL(room.url);
      if (
        room.name !== name ||
        url.protocol !== "https:" ||
        !/^[a-z0-9-]+\.daily\.co$/.test(url.hostname) ||
        url.username ||
        url.password ||
        url.port ||
        url.pathname.replace(/\/$/, "") !== "/" + name
      ) {
        throw new Error("Unexpected video room");
      }

      const tokenResult = await call("meeting-tokens", {
        properties: {
          room_name: name,
          nbf,
          exp,
          eject_at_token_exp: true,
          is_owner: role === "doctor",
          user_id: role,
          user_name: role === "doctor" ? "Profesional de salud" : "Paciente",
          enable_recording: [],
          enable_recording_ui: false,
          start_cloud_recording: false,
          auto_start_transcription: false,
          enable_live_captions_ui: false,
          permissions: {
            canAdmin: role === "doctor" ? ["participants"] : false,
          },
        },
      });
      if (!tokenResult.ok) throw new Error("Video token unavailable");
      const { token } = tokenResponse.parse(await tokenResult.json());
      url.search = "";
      url.hash = "";
      url.searchParams.set("t", token);
      return { iframeUrl: url.toString() };
    },
  };
}
