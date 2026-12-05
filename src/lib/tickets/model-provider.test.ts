import { describe, expect, it } from "vitest"

import { modelProvider, modelShortName } from "@/lib/tickets/model-provider"

describe("modelProvider", () => {
  it("recognises Claude models, including gateway and Bedrock ids", () => {
    expect(modelProvider("claude-opus-5-5")).toBe("anthropic")
    expect(modelProvider("anthropic/claude-sonnet-4")).toBe("anthropic")
    expect(modelProvider("us.anthropic.claude-sonnet-4")).toBe("anthropic")
    expect(modelProvider("Claude-Haiku-4")).toBe("anthropic")
  })

  it("recognises OpenAI models by segment", () => {
    expect(modelProvider("gpt-5")).toBe("openai")
    expect(modelProvider("GPT-4o")).toBe("openai")
    expect(modelProvider("chatgpt-4o-latest")).toBe("openai")
    expect(modelProvider("codex-mini")).toBe("openai")
    expect(modelProvider("o1")).toBe("openai")
    expect(modelProvider("o3-mini")).toBe("openai")
    expect(modelProvider("openai/o4-mini")).toBe("openai")
    expect(modelProvider("azure:gpt-4.1")).toBe("openai")
    expect(modelProvider("openai/gpt-oss-120b")).toBe("openai")
  })

  it("recognises Gemini models", () => {
    expect(modelProvider("gemini-2.5-pro")).toBe("google")
    expect(modelProvider("google/gemini-2.5-flash")).toBe("google")
    expect(modelProvider("Gemini-3")).toBe("google")
  })

  it("is null for other models", () => {
    expect(modelProvider("llama-3")).toBeNull()
    expect(modelProvider("grok-4")).toBeNull()
    expect(modelProvider("mistral-large")).toBeNull()
    expect(modelProvider("ollama")).toBeNull()
    expect(modelProvider("o")).toBeNull()
    expect(modelProvider("opus")).toBeNull()
  })
})

describe("modelShortName", () => {
  it("shortens Claude ids to family and version", () => {
    expect(modelShortName("claude-opus-5-5")).toBe("Opus 5.5")
    expect(modelShortName("claude-sonnet-4-5-20250929")).toBe("Sonnet 4.5")
    expect(modelShortName("claude-opus-4-1")).toBe("Opus 4.1")
    expect(modelShortName("claude-opus-4")).toBe("Opus 4")
    expect(modelShortName("claude-3-5-sonnet-20240620")).toBe("Sonnet 3.5")
    expect(modelShortName("claude-3-5-sonnet@20240620")).toBe("Sonnet 3.5")
    expect(modelShortName("anthropic/claude-haiku-4-5")).toBe("Haiku 4.5")
    expect(
      modelShortName("us.anthropic.claude-sonnet-4-20250514-v1:0")
    ).toBe("Sonnet 4")
    expect(modelShortName("Claude-Fable-5-2")).toBe("Fable 5.2")
    expect(modelShortName("claude-2.1")).toBe("Claude 2.1")
    expect(modelShortName("claude-sonnet-4-20250514-thinking")).toBe("Sonnet 4")
    expect(modelShortName("claude-3-7-sonnet-20250219-thinking")).toBe(
      "Sonnet 3.7"
    )
  })

  it("shortens OpenAI ids", () => {
    expect(modelShortName("gpt-5.1-codex")).toBe("GPT-5.1 Codex")
    expect(modelShortName("gpt-5-mini")).toBe("GPT-5 mini")
    expect(modelShortName("gpt-4o-2024-08-06")).toBe("GPT-4o")
    expect(modelShortName("openai/gpt-5")).toBe("GPT-5")
    expect(modelShortName("chatgpt-4o-latest")).toBe("ChatGPT-4o")
    expect(modelShortName("codex-mini")).toBe("Codex mini")
    expect(modelShortName("openai/o4-mini")).toBe("o4-mini")
    expect(modelShortName("O3")).toBe("o3")
    expect(modelShortName("openai/gpt-oss-120b")).toBe("gpt-oss-120b")
    expect(modelShortName("gpt-oss:20b")).toBe("gpt-oss:20b")
    expect(modelShortName("gpt-3.5-turbo-0125")).toBe("GPT-3.5 Turbo")
    expect(modelShortName("gpt-4-1106-preview")).toBe("GPT-4 Preview")
    expect(modelShortName("gpt-4-32k")).toBe("GPT-4 32k")
    expect(modelShortName("o3-pro-2025-06-10")).toBe("o3-pro")
  })

  it("shortens Gemini ids", () => {
    expect(modelShortName("gemini-2.5-pro")).toBe("Gemini 2.5 Pro")
    expect(modelShortName("google/gemini-2.5-flash-lite")).toBe(
      "Gemini 2.5 Flash Lite"
    )
    expect(modelShortName("gemini-3-pro-preview")).toBe("Gemini 3 Pro Preview")
    expect(modelShortName("gemini-2.5-pro-exp-03-25")).toBe("Gemini 2.5 Pro")
    expect(modelShortName("gemini-1.5-pro-002")).toBe("Gemini 1.5 Pro")
  })

  it("keeps unknown ids unchanged", () => {
    expect(modelShortName("llama-3.3-70b")).toBe("llama-3.3-70b")
    expect(modelShortName("grok-4")).toBe("grok-4")
    expect(
      modelShortName("anthropic/claude-abcdefghijklmnopqrstuvwxyz")
    ).toBe("anthropic/claude-abcdefghijklmnopqrstuvwxyz")
  })
})
