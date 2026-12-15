export function normalizeMonitorTags(value: string | undefined): string[] {
  const tags = [...new Set(
    (value ?? "")
      .split(",")
      .map((tag) => tag.trim().toLowerCase())
      .filter(Boolean),
  )].sort();
  if (
    tags.length > 10 ||
    tags.some((tag) => tag.length > 32 || !/^[\p{L}\p{N}][\p{L}\p{N} ._-]*$/u.test(tag))
  ) {
    throw new Error("Use up to 10 tags, each 32 characters or fewer");
  }
  return tags;
}
