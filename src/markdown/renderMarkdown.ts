import DOMPurify from "dompurify";
import { marked } from "marked";

// 出力の中のリンクは reloqui の画面から離れずに開けるよう、新しいタブにする
DOMPurify.addHook("afterSanitizeAttributes", (node) => {
  if (node.tagName === "A") {
    node.setAttribute("target", "_blank");
    node.setAttribute("rel", "noopener noreferrer");
  }
});

// エージェントの出力は外から来た文章なので、HTML として埋め込む前に必ず消毒する
export function renderMarkdown(markdown: string): string {
  return DOMPurify.sanitize(marked.parse(markdown, { async: false }));
}
