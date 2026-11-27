import { execFile } from "node:child_process";
import { homedir } from "node:os";

export type ExecOptions = { cwd?: string };

export type Exec = (
  command: string,
  args: string[],
  input: string,
  options: ExecOptions,
) => Promise<{ stdout: string }>;

export function execWithStdin(
  command: string,
  args: string[],
  input: string,
  options: ExecOptions,
): Promise<{ stdout: string }> {
  return new Promise((resolve, reject) => {
    const child = execFile(command, args, { cwd: options.cwd || homedir() }, (error, stdout, stderr) => {
      if (error) {
        reject(new Error(`${error.message}\n${stderr}`));
        return;
      }
      resolve({ stdout });
    });
    child.stdin?.end(input);
  });
}
