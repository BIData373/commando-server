export function findMissingEnv(required: Record<string, string | undefined>) {
  return Object.entries(required)
    .filter(([, value]) => !value)
    .map(([name]) => name);
}
