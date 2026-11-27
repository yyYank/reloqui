import type { InboxItem } from "./types";

// API とつなぐまでの表示確認用データ
function at(daysAgo: number, hours: number, minutes: number): Date {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), now.getDate() - daysAgo, hours, minutes);
}

export const dummyItems: InboxItem[] = [
  {
    id: "morning-review",
    kind: "report",
    title: "毎朝の棚卸しレポート",
    excerpt: "昨日からの変化、停滞しているタスク、次の提案をまとめました。",
    status: "needs-review",
    receivedAt: at(0, 8, 2),
    run: { startedAt: at(0, 8, 0), finishedAt: at(0, 8, 2) },
    summary: "全体として順調に進んでいます。2件が停滞しており、対応方針の確認が必要です。",
    sections: [
      {
        heading: "昨日からの主な変化",
        items: ["PR #482 の実装が完了", "タスク「検索のリファクタリング」に進展なし（3日間）"],
      },
      {
        heading: "次の提案",
        items: ["PR #482 をレビューする", "「検索のリファクタリング」の対応方針を決める"],
      },
      {
        heading: "確認が必要なこと",
        items: ["リファクタリングの優先度（今週対応するかどうか）"],
      },
    ],
  },
  {
    id: "pr-482",
    kind: "pull-request",
    title: "PRのレビュー依頼（#482）",
    excerpt: "実装が完了し、レビューの準備ができました。",
    status: "needs-review",
    receivedAt: at(1, 18, 47),
    run: { startedAt: at(1, 18, 30), finishedAt: at(1, 18, 47) },
    summary: "PR #482 の実装が完了し、テストも通っています。",
    sections: [{ heading: "変更内容", items: ["検索APIのページング対応", "テストの追加"] }],
  },
  {
    id: "docs-update",
    kind: "document",
    title: "ドキュメントの更新",
    excerpt: "READMEの更新とリファレンスの追記を行いました。",
    status: "done",
    receivedAt: at(1, 14, 20),
    run: { startedAt: at(1, 14, 10), finishedAt: at(1, 14, 20) },
    summary: "READMEとリファレンスを最新の仕様に合わせました。",
    sections: [{ heading: "更新したもの", items: ["README.md", "docs/reference.md"] }],
  },
];
