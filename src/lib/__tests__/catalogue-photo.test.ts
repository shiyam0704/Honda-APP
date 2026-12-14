import { describe, expect, it } from "vitest";
import {
  availableColourIdsForSelection,
  resolveCataloguePhoto,
  type CatalogueProductPhoto,
} from "@/lib/catalogue-photo";

const products: CatalogueProductPhoto[] = [
  {
    id: "p1",
    vehicle_model_id: "m-activa125",
    vehicle_variant_id: "v-disc",
    colour_id: "c-black",
    photo_url: "ws/scooters/p1-black.webp",
  },
  {
    id: "p2",
    vehicle_model_id: "m-activa125",
    vehicle_variant_id: "v-disc",
    colour_id: "c-red",
    photo_url: "ws/scooters/p2-red.webp",
  },
  {
    id: "p3",
    vehicle_model_id: "m-activa125",
    vehicle_variant_id: "v-disc",
    colour_id: "c-blue",
    photo_url: null, // No photo uploaded for this colour
  },
  {
    id: "p4",
    vehicle_model_id: "m-activa125",
    vehicle_variant_id: "v-smart",
    colour_id: "c-black",
    photo_url: "ws/scooters/p4-smart-black.webp",
  },
  {
    id: "p5",
    vehicle_model_id: "m-activa125",
    vehicle_variant_id: "v-smart",
    colour_id: "c-gray",
    photo_url: "ws/scooters/p5-smart-gray.webp",
  },
];

describe("resolveCataloguePhoto & availableColourIdsForSelection", () => {
  const model = { id: "m-activa125", image_url: "ws/scooters/p1-black.webp" };

  it("returns the exact variant + colour photo and updates dynamically when variant or colour changes", () => {
    expect(resolveCataloguePhoto(products, model, "v-disc", "c-black")).toBe(
      "ws/scooters/p1-black.webp",
    );
    expect(resolveCataloguePhoto(products, model, "v-disc", "c-red")).toBe(
      "ws/scooters/p2-red.webp",
    );
    expect(resolveCataloguePhoto(products, model, "v-smart", "c-black")).toBe(
      "ws/scooters/p4-smart-black.webp",
    );
    expect(resolveCataloguePhoto(products, model, "v-smart", "c-gray")).toBe(
      "ws/scooters/p5-smart-gray.webp",
    );
  });

  it("NEVER falls back to a different colour or different variant photo when the selected colour has no image", () => {
    // v-disc + c-blue exists with photo_url=null -> MUST return null, never red/black!
    expect(resolveCataloguePhoto(products, model, "v-disc", "c-blue")).toBeNull();
    // v-disc + c-gray does not exist on v-disc (only on v-smart) -> MUST return null!
    expect(resolveCataloguePhoto(products, model, "v-disc", "c-gray")).toBeNull();
    // Model-level c-blue with no variant -> still null, never model.image_url!
    expect(resolveCataloguePhoto(products, model, null, "c-blue")).toBeNull();
  });

  it("uses model default cover only when no specific colour is selected", () => {
    expect(resolveCataloguePhoto(products, model, null, null)).toBe("ws/scooters/p1-black.webp");
  });

  it("scopes available colours strictly to the selected variant", () => {
    expect(availableColourIdsForSelection(products, "m-activa125", "v-disc")).toEqual([
      "c-black",
      "c-red",
      "c-blue",
    ]);
    expect(availableColourIdsForSelection(products, "m-activa125", "v-smart")).toEqual([
      "c-black",
      "c-gray",
    ]);
  });
});
