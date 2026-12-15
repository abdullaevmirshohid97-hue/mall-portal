import { describe, expect, it } from "vitest";
import { botUsername, telegramStoreLink } from "./telegram";

describe("botUsername", () => {
  it("accepts a bot name with or without @", () => {
    expect(botUsername("PoytaxtMallBot")).toBe("PoytaxtMallBot");
    expect(botUsername(" @poytaxt_mall_bot ")).toBe("poytaxt_mall_bot");
  });

  it("hides the button when the name is missing or not a bot", () => {
    for (const raw of [undefined, null, "", "@", "poytaxt_mall", "1mallbot", "bot", "a b_bot", "x".repeat(40) + "bot", "evil.com/bot"]) {
      expect(botUsername(raw)).toBeNull();
    }
  });
});

describe("telegramStoreLink", () => {
  it("opens the bot with the store in the /start payload", () => {
    expect(telegramStoreLink("PoytaxtMallBot", "sharq-libos")).toBe("https://t.me/PoytaxtMallBot?start=store-sharq-libos");
  });

  it("still opens the bot when the slug is too long for a payload", () => {
    expect(telegramStoreLink("PoytaxtMallBot", "a".repeat(60))).toBe("https://t.me/PoytaxtMallBot");
  });
});
