import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { writeText } from "../jsonFile";
import { defaultOllamaSettings } from "../schedules/ollamaSettings";
import { renderCodexConfig, renderModelCatalog } from "./agents/codexOllamaConfig";
import { createOllamaAgent } from "./agents/ollamaAgent";
import { type Exec, execWithStdin } from "./exec";
import { createAgentRunner, type Runner } from "./runTask";

// タスクの設定から codex の設定一式を data/codex-ollama/<タスクID>/ に書き、そこを CODEX_HOME にして動かす。
// 実行のたびに書き直すので、動きを決めるのはいつも reloqui に保存した設定になる
export function createOllamaRunner(dataDir: string, exec: Exec = execWithStdin): Runner {
  return {
    run: async (prompt, options, task) => {
      const settings = task?.ollama ?? defaultOllamaSettings;
      const codexHome = join(dataDir, "codex-ollama", task?.id ?? "default");
      const modelCatalogPath = join(codexHome, "model.json");
      await mkdir(codexHome, { recursive: true });
      await writeText(modelCatalogPath, renderModelCatalog(settings.model));
      await writeText(join(codexHome, "config.toml"), renderCodexConfig(settings, modelCatalogPath));
      const agent = createOllamaAgent(exec, { codexHome, blockOutbound: settings.blockOutbound });
      return createAgentRunner(agent).run(prompt, options);
    },
  };
}
