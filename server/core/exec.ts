import { execFile } from "node:child_process";

export type Exec = (command: string, args: string[], input: string) => Promise<{ stdout: string }>;

export function execWithStdin(command: string, args: string[], input: string): Promise<{ stdout: string }> {
  return new Promise((resolve, reject) => {
    const child = execFile(command, args, (error, stdout, stderr) => {
      if (error) {
        reject(new Error(`${error.message}\n${stderr}`));
        return;
      }
      resolve({ stdout });
    });
    child.stdin?.end(input);
  });
}
