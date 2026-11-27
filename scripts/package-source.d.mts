export function shouldIncludeSourcePath(relativePath: unknown): boolean;
export function selectSourceFiles(sourceDirectory: string): Promise<string[]>;
export function packageSource(
  sourceDirectory: string,
  destinationFile: string,
): Promise<{ files: number; pngFiles: number; bytes: number }>;
