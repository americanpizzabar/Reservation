import { describe, expect, it } from "vitest";
import { AMENITIES, amenityLabel, groupAmenities } from "@/lib/amenities";

describe("groupAmenities", () => {
  it("keeps every known amenity exactly once and drops unknown keys", () => {
    const keys = Object.keys(AMENITIES);
    const grouped = groupAmenities([...keys, "not-a-real-amenity"]);
    expect(grouped.flatMap((g) => g.keys).sort()).toEqual([...keys].sort());
    expect(grouped.every((g) => g.keys.length > 0)).toBe(true);
  });
  it("returns nothing for an empty list", () => {
    expect(groupAmenities([])).toEqual([]);
  });
  it("has an English and a Japanese label for every amenity", () => {
    for (const key of Object.keys(AMENITIES)) {
      expect(amenityLabel(key, "en")).not.toMatch(/[ぁ-んァ-ヶ一-龠]/);
      expect(amenityLabel(key, "ja").trim()).not.toBe("");
    }
  });
});
