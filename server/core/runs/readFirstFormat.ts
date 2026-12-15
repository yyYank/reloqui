// ollama ランナーで先に動かしたコマンドの出力を、モデルに渡す前に整える。
// JSON の日本語は符号（ラ など）のままだと小さいモデルには読めないので、読み直して書き出すことで日本語に戻す。
// 文字列の置き換えで戻すと、本文の中の \ や " を壊しうるので使わない
export function formatReadFirst(stdout: string): string {
  let value: unknown;
  try {
    value = JSON.parse(stdout);
  } catch {
    return stdout;
  }
  // Slack は失敗しても終了コード 0 で ok: false を返す。そのまま渡すとモデルが失敗に気づかないので、ここで失敗にする
  if (isSlackError(value)) {
    throw new Error(`Slack のエラー：${value.error}`);
  }
  if (isSlackHistory(value)) {
    return formatSlackHistory(value.messages);
  }
  return JSON.stringify(value, null, 2);
}

type SlackMessage = { ts?: string; user?: string; bot_id?: string; text?: string; files?: { name?: string }[] };

function isSlackError(value: unknown): value is { ok: false; error?: string } {
  return typeof value === "object" && value !== null && (value as { ok?: unknown }).ok === false;
}

// Slack の会話（conversations.history）かどうかは、出力の形（messages の並び）で見分ける
function isSlackHistory(value: unknown): value is { messages: SlackMessage[] } {
  return typeof value === "object" && value !== null && Array.isArray((value as { messages?: unknown }).messages);
}

const tokyoTime = new Intl.DateTimeFormat("sv-SE", {
  timeZone: "Asia/Tokyo",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
});

// 本文以外の項目（blocks・files の ID や URL など）は読む邪魔になるので落とし、1 件を 1 行の「時刻 投稿者：本文」にする。
// Slack は新しい順に返すので、読みやすいよう古い順に並べ替える。本文の改行やメンションは書き換えない
function formatSlackHistory(messages: SlackMessage[]): string {
  return [...messages]
    .sort((a, b) => Number(a.ts) - Number(b.ts))
    .map(({ ts, user, bot_id, text, files = [] }) => {
      const time = tokyoTime.format(new Date(Number(ts) * 1000));
      const names = files.map(({ name }) => name).filter(Boolean);
      const attached = names.length > 0 ? `（ファイル：${names.join("、")}）` : "";
      // bot の投稿は user がないので、bot_id を投稿者にする
      return `${time} ${user ?? bot_id}：${text || "（本文なし）"}${attached}`;
    })
    .join("\n");
}
