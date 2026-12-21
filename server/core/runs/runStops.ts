// 実行中の実行を、人が画面から止めるための合図。サーバーのメモリにだけ持つ
export class RunStops {
  private readonly controllers = new Map<string, AbortController>();

  begin(runId: string): AbortSignal {
    const controller = new AbortController();
    this.controllers.set(runId, controller);
    return controller.signal;
  }

  // 実行中でなければ何もせず false を返す
  stop(runId: string): boolean {
    const controller = this.controllers.get(runId);
    controller?.abort();
    return controller !== undefined;
  }

  clear(runId: string): void {
    this.controllers.delete(runId);
  }
}
