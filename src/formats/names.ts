export const archiveSuffix = /\.(?:familytree|(?:family\.)?zip)$/i;
export const archiveName = (name: string) => part(name.replace(archiveSuffix, '')) + '.familytree';
export function part(s: string) {
  return (
    String(s)
      .replace(/[<>:"/\\|?*\x00-\x1f]/g, '-')
      .replace(/^\.+|[ .]+$/g, '')
      .slice(0, 120) || 'file'
  );
}
