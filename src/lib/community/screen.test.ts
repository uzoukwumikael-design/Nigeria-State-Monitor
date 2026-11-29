import { describe, expect, it } from "vitest";
import { screenText } from "@/lib/community/screen";

describe("screenText", () => {
  it.each([
    ["Double your money in 24 hours, guaranteed profit!", "looks like spam or a scam"],
    ["Please whatsapp me for the best crypto signals", "looks like spam or a scam"],
    ["Click the link to claim, send me your BVN", "looks like spam or a scam"],
    ["join t.me/earnfast today", "looks like spam or a scam"],
    ["All Igbo must be killed", "possible incitement to violence"],
    ["we should burn all those people tonight", "possible incitement to violence"],
    ["attack them tonight at the market", "possible incitement to violence"],
    ["THIS ROAD IS ABSOLUTELY TERRIBLE AND NOBODY IS DOING ANYTHING ABOUT IT AT ALL", "looks like shouting or repeated text"],
    ["aaaaaaaaaaaaaaaaaaaa help", "looks like shouting or repeated text"],
    ["fix fix fix fix fix fix fix fix fix fix fix fix fix please", "looks like shouting or repeated text"],
  ])("holds %s", (text, reason) => {
    expect(screenText(text)).toEqual({ hold: true, reason });
  });

  it.each([
    "The main road beside the market has been under water since the morning rain.",
    "Police checkpoint on the expressway caused a long queue near the toll gate.",
    "Fuel price rose from 650 to 900 naira at three stations in our area.",
    "Some youths blocked the road to protest the lack of electricity for two weeks.",
    "The clash left several people injured and shops closed; residents want peace.",
    "A report of a fire at the market, the fire service arrived within the hour.",
  ])("lets ordinary reporting through: %s", (text) => {
    expect(screenText(text).hold).toBe(false);
  });
});
