import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { writeText } from "../jsonFile";
import { defaultOllamaSettings, type OllamaSettings } from "../schedules/ollamaSettings";
import { renderCodexConfig, renderModelCatalog } from "./agents/codexOllamaConfig";
import { createOllamaAgent } from "./agents/ollamaAgent";
import { type Exec, execWithStdin } from "./exec";
import { parseOutcome, withStatusInstruction } from "./outcome";
import type { Runner } from "./runTask";

// タスクの設定から codex の設定一式を data/codex-ollama/<タスクID>/ に書き、そこを CODEX_HOME にして動かす。
// 実行のたびに書き直すので、動きを決めるのはいつも reloqui に保存した設定になる
type Fetch = (url: string) => Promise<Response>;

// ollama はタグを省いたモデル名を :latest として扱う
function withTag(model: string): string {
  return model.includes(":") ? model : `${model}:latest`;
}

// codex を動かしてから失敗すると原因が分かりにくいので、先に ollama の起動とモデルの有無を確かめ、直し方を添えて失敗させる
async function checkOllama({ baseUrl, model }: OllamaSettings, fetchUrl: Fetch): Promise<void> {
  const base = baseUrl.replace(/\/+$/, "");
  const res = await fetchUrl(`${base}/api/tags`).catch(() => undefined);
  if (!res?.ok) {
    throw new Error(
      `ollama（${baseUrl}）に接続できません。OLLAMA_CONTEXT_LENGTH=65536 ollama serve で起動してください`,
    );
  }
  const { models = [] } = (await res.json().catch(() => ({}))) as { models?: { name?: string }[] };
  if (!models.some(({ name }) => name === withTag(model))) {
    throw new Error(`モデル ${model} が ollama に入っていません。ollama pull ${model} で入れてください`);
  }
}

// codex に渡す指示文を組み立てる。先に読んだ内容（readFirst）は、指示文の後ろに添える場所としてここに置く
function composePrompt(prompt: string, readFirst: string[] = []): string {
  return withStatusInstruction([prompt, ...readFirst].join("\n\n"));
}

export function createOllamaRunner(dataDir: string, exec: Exec = execWithStdin, fetchUrl: Fetch = fetch): Runner {
  return {
    run: async (prompt, options, task) => {
      const settings = task?.ollama ?? defaultOllamaSettings;
      await checkOllama(settings, fetchUrl);
      const codexHome = join(dataDir, "codex-ollama", task?.id ?? "default");
      const modelCatalogPath = join(codexHome, "model.json");
      await mkdir(codexHome, { recursive: true });
      await writeText(modelCatalogPath, renderModelCatalog(settings.model));
      await writeText(join(codexHome, "config.toml"), renderCodexConfig(settings, modelCatalogPath));
      const agent = createOllamaAgent(exec, { codexHome, blockOutbound: settings.blockOutbound });
      const output = await agent.ask(composePrompt(prompt), options);
      return { output, outcome: parseOutcome(output) };
    },
  };
}
