export const matchesImageAccept = (file: File, accept: string): boolean => {
  const mimeType = file.type.toLowerCase();
  const name = file.name.toLowerCase();
  return accept.toLowerCase().split(',').some((part) => {
    const type = part.trim();
    if (!type) return false;
    if (type.startsWith('.')) return name.endsWith(type);
    if (type.endsWith('/*')) return mimeType.startsWith(type.slice(0, -1));
    return mimeType === type;
  });
};
