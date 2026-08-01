import {
  createModels,
  fauxAssistantMessage,
  fauxProvider,
  fauxToolCall,
} from "@earendil-works/pi-ai";
import type { HarnessProvider } from "./pi-harness-service.js";

export function createDemoProvider(mode: "run" | "resume" = "run"): HarnessProvider {
  const faux = fauxProvider({ tokensPerSecond: 10_000 });
  faux.setResponses(
    mode === "run"
      ? [
          fauxAssistantMessage(fauxToolCall("read", { path: "README.md" }, { id: "demo-read" }), {
            stopReason: "toolUse",
          }),
          fauxAssistantMessage("Demo completed after reading README.md."),
        ]
      : [fauxAssistantMessage("Demo resumed from the persisted PI session.")],
  );
  const models = createModels();
  models.setProvider(faux.provider);
  return { models, model: faux.getModel() };
}
