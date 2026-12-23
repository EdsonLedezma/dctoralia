import { describe, expect, it, vi } from "vitest";
import { dailyVideoProvider } from "./daily";

const room = { name: "dopilot-test", nbf: 1_800_000_000, exp: 1_800_004_200 };
const roomData = {
  name: room.name,
  privacy: "private",
  url: "https://clinic.daily.co/" + room.name,
};

describe("Daily video provider", () => {
  it("uses one private room and issues separate scoped owner and patient tokens without recording", async () => {
    const request = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(new Response(null, { status: 404 }))
      .mockResolvedValueOnce(Response.json(roomData))
      .mockResolvedValueOnce(Response.json({ token: "doctor-only" }))
      .mockResolvedValueOnce(Response.json(roomData))
      .mockResolvedValueOnce(Response.json({ token: "patient-only" }));
    const provider = dailyVideoProvider("mock-key", request);

    const doctor = await provider.createAccess(room, "doctor");
    const patient = await provider.createAccess(room, "patient");
    expect(new URL(doctor.iframeUrl).searchParams.get("t")).toBe("doctor-only");
    expect(new URL(patient.iframeUrl).searchParams.get("t")).toBe(
      "patient-only",
    );

    const posts = request.mock.calls.filter(
      ([, init]) => init?.method === "POST",
    );
    const payloads = posts.map(
      ([, init]) => JSON.parse(String(init?.body)) as unknown,
    );
    expect(payloads).toMatchObject([
      {
        name: room.name,
        privacy: "private",
        properties: {
          nbf: room.nbf,
          exp: room.exp,
          eject_at_room_exp: true,
          enable_recording: [],
        },
      },
      {
        properties: {
          room_name: room.name,
          nbf: room.nbf,
          exp: room.exp,
          is_owner: true,
          enable_recording: [],
        },
      },
      {
        properties: {
          room_name: room.name,
          nbf: room.nbf,
          exp: room.exp,
          is_owner: false,
          enable_recording: [],
        },
      },
    ]);
  });

  it("never issues a token for a room URL outside Daily", async () => {
    const request = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        Response.json({
          ...roomData,
          url: "https://untrusted.example/" + room.name,
        }),
      );
    await expect(
      dailyVideoProvider("mock-key", request).createAccess(room, "doctor"),
    ).rejects.toThrow("Unexpected video room");
    expect(request).toHaveBeenCalledTimes(1);
  });
});
