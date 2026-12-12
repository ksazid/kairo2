import { describe, expect, it } from "vitest";
import { brandExamplePosts } from "./brand-examples";

const rich = [
  { fieldKey: "audience.primary", value: "Families in Indiranagar", state: "confirmed" },
  { fieldKey: "identity.offers", value: "Weekday thali ₹249, 12–3pm", state: "confirmed" },
  { fieldKey: "identity.geography", value: "Indiranagar, Bengaluru", state: "confirmed" },
  { fieldKey: "identity.language", value: "Hinglish, dish names in Hindi", state: "confirmed" },
  { fieldKey: "voice.vocabulary", value: "Ghar jaisa khana; pet bhar, dil khush", state: "confirmed" },
  { fieldKey: "audience.pains", value: "Bland office lunch; long queues", state: "confirmed" },
  { fieldKey: "content.terminology", value: "Dal Tadka, Jeera Rice, Masala Chaas", state: "confirmed" },
];

describe("example posts from Brand DNA", () => {
  it("builds Post, Carousel and Reel only from confirmed fields", () => {
    const examples = brandExamplePosts(rich, "Sharma Kitchen");
    expect(examples.map((example) => example.format)).toEqual(["post", "carousel", "reel"]);
    const text = JSON.stringify(examples);
    expect(text).toContain("₹249");
    expect(text).toContain("Ghar jaisa khana");
    expect(text).toContain("Dal Tadka");
    expect(text).toContain("Hinglish");
    expect(examples[0]!.missing).toEqual([]);
    expect(examples[0]!.usedFields).toContain("identity.offers");
  });

  it("unconfirmed offers become visible placeholders, never invented prices", () => {
    const examples = brandExamplePosts([
      { fieldKey: "identity.offers", value: "Maybe 50% off everything", state: "inferred" },
    ], "Demo Brand");
    const text = JSON.stringify(examples);
    expect(text).not.toContain("50%");
    expect(text).toContain("[confirm: offers & prices]");
    expect(examples[0]!.missing).toContain("offers & prices");
  });
});
