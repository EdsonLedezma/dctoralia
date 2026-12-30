import { describe, expect, it } from "vitest";
import { beamKeyframes, beamsAllowed } from "./beam-controller";

describe("card border beam", () => {
  it("reaches every corner at constant speed and closes the lap", () => {
    const frames = beamKeyframes(300, 100);
    expect(frames.map((frame) => frame.offset)).toEqual([
      0, 0.375, 0.5, 0.875, 1,
    ]);
    expect(frames[2]!.transform).toBe("translate(300px, 100px)");
    expect(frames[4]!.transform).toBe(frames[0]!.transform);
  });
  it("limits simultaneous beams and stops them with reduced motion", () => {
    expect(beamsAllowed({ coarse: true, reduce: false })).toBe(3);
    expect(beamsAllowed({ coarse: false, reduce: false })).toBe(6);
    expect(beamsAllowed({ coarse: false, reduce: true })).toBe(0);
  });
});
