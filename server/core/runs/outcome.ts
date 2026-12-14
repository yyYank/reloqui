export type Outcome = "done" | "needs-review";

const statusLine = /^RELOQUI_STATUS:\s*(done|needs-review)\s*$/;

// CLI が正常終了しても作業したとは限らないので、エージェント自身に結果を申告させる
export function withStatusInstruction(prompt: string): string {
  return `${prompt}

---
この依頼は reloqui から自動で実行されています。人間はこの場で応答できません。
- 質問や確認で止まらず、指示の範囲で判断して最後まで進めてください。
- 人間の判断が必要で進められない場合は、その理由と必要な判断を書いてください。
- 何をしたか（変更した対象と件数）を報告してください。
- 次回の実行へ引き継ぎたいこと（どこまで見たか、どの判断をしたか）があれば、RELOQUI_MEMORY_BEGIN だけの行と RELOQUI_MEMORY_END だけの行で囲んで、タスクの記憶の全文を書いてください。
  - 書いた内容で記憶を丸ごと置き換えます。いまの記憶にある人間の決めごとは、消さずに残してください。
  - 引き継ぐことがなければ書かないでください（記憶はそのまま残ります）。
- 出力の最後の行には、次のどちらかだけを書いてください。
  - 依頼を最後までやり終えた: RELOQUI_STATUS: done
  - やり終えていない、または人間の判断が必要: RELOQUI_STATUS: needs-review`;
}

function lines(output: string): string[] {
  return output.trimEnd().split("\n");
}

export function parseOutcome(output: string): Outcome {
  const match = statusLine.exec(lines(output).at(-1)?.trim() ?? "");
  return match?.[1] === "done" ? "done" : "needs-review";
}

export function stripStatusLine(output: string): string {
  const all = lines(output);
  return statusLine.test(all.at(-1)?.trim() ?? "") ? all.slice(0, -1).join("\n").trimEnd() : output;
}

// 実行した時点で判定した結果を使う。古い実行には無いので出力から判定する
export function outcomeOf(run: { output?: string; outcome?: Outcome }): Outcome {
  return run.outcome ?? parseOutcome(run.output ?? "");
}
