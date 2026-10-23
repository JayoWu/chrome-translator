import { protectTechnicalTerms } from "./technicalTerms";

test("leaves ambiguous agent and token terms for the model to judge", () => {
  const protectedValue = protectTechnicalTerms(
    "Give agents reusable instructions and supporting files. Count input tokens."
  );

  expect(protectedValue.terms).toEqual([]);
  expect(protectedValue.text).toBe(
    "Give agents reusable instructions and supporting files. Count input tokens."
  );
});

test("does not preserve ambiguous terms in ordinary language", () => {
  const protectedValue = protectTechnicalTerms(
    "The travel agent gave me a token of appreciation."
  );

  expect(protectedValue.terms).toEqual([]);
  expect(protectedValue.text).toBe(
    "The travel agent gave me a token of appreciation."
  );
});

test("protects technical names and identifier shapes without a manual list", () => {
  const protectedValue = protectTechnicalTerms(
    "Train 3DGS with PyTorch on GPU and call useEffect from api_client.v2."
  );

  expect(protectedValue.terms).toEqual([
    "3DGS",
    "PyTorch",
    "GPU",
    "useEffect",
    "api_client.v2",
  ]);
  expect(protectedValue.restore(protectedValue.text)).toBe(
    "Train 3DGS with PyTorch on GPU and call useEffect from api_client.v2."
  );
});

test("restores placeholders even when the model inserts spaces", () => {
  const protectedValue = protectTechnicalTerms("Use ChatGPT and CUDA.");
  expect(protectedValue.restore("使用 {{ KTT0 }} 和 {{KTT1}}。")).toBe(
    "使用 ChatGPT 和 CUDA。"
  );
});
