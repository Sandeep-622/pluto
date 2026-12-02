import { describe, expect, it } from "vitest";
import { conversationContext, patientPopulation } from "@api/server/conversation";
import type { ChatRequest } from "@/lib/contract";

const user = (content: string): ChatRequest["history"][number] => ({ role: "user", content, includeWeb: false });

describe("patient scope and follow-up retrieval", () => {
  it.each([
    ["Headache in a 5-year-old", "pediatric"],
    ["Fever in a 6 month old", "pediatric"],
    ["Fever in a child aged 36 months", "pediatric"],
    ["Fever at age: 24 months", "pediatric"],
    ["Fever in a baby aged 20 hours", "pediatric"],
    ["What is not typical of headache in a 5-year-old?", "pediatric"],
    ["Asthma in a patient aged 45", "adult"],
    ["Compare children and adults", "mixed"],
    ["A 5 year old and a 40 year old", "mixed"],
    ["What causes headache?", "unspecified"],
    ["Discuss this in people 16 to 21 years old", "unspecified"],
    ["Headache in a 16-21-year-old", "unspecified"],
    ["What about patients who are not 15-year-old children?", "unspecified"],
    ["Not pediatric asthma", "unspecified"]
  ])("routes %s conservatively", (question, population) => {
    expect(patientPopulation(question)).toBe(population);
  });

  it("keeps the subject and explicit age through chained follow-ups, without using assistant claims as a query", () => {
    const context = conversationContext({ question: "Explain the second point", includeWeb: false, history: [
      user("Headache in a 5-year-old"),
      { role: "assistant", content: "An earlier generated explanation", includeWeb: false },
      user("Why?"),
      { role: "assistant", content: "Private web answer", includeWeb: true }
    ] });
    expect(context.population).toBe("pediatric");
    expect(context.retrievalQuery).toContain("Headache in a 5-year-old");
    expect(context.retrievalQuery).not.toContain("generated explanation");
    expect(JSON.stringify(context.priorTurns)).not.toContain("Private web answer");
  });

  it("does not inherit a previous child's age for a fresh topic or through a new-topic boundary", () => {
    const history = [user("Headache in a 5-year-old")];
    expect(conversationContext({ question: "Explain hypertension", includeWeb: false, history })).toMatchObject({ population: "unspecified", retrievalQuery: "Explain hypertension" });
    const followUp = conversationContext({ question: "What are its causes?", includeWeb: false, history: [...history, user("Explain hypertension")] });
    expect(followUp.population).toBe("unspecified");
    expect(followUp.retrievalQuery).not.toContain("5-year-old");
    for (const question of ["Also explain hypertension", "Why does pneumonia cause fever?"]) {
      expect(conversationContext({ question, includeWeb: false, history })).toMatchObject({ population: "unspecified", retrievalQuery: question });
    }
    expect(conversationContext({ question: "And symptoms?", includeWeb: false, history }).population).toBe("pediatric");
  });

  it("honors a new explicit age and does not inherit after a negated population", () => {
    const history = [user("Headache in a 5-year-old")];
    expect(conversationContext({ question: "What about a 40-year-old?", includeWeb: false, history }).population).toBe("adult");
    expect(conversationContext({ question: "What about patients who are not children?", includeWeb: false, history }).population).toBe("unspecified");
  });
});
