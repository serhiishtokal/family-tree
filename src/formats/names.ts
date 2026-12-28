export const archiveSuffix = /\.familytree$/i;
export const archiveName = (name: string) => part(name.replace(archiveSuffix, '')) + '.familytree';
function part(s: string) {
  return (
    String(s)
      .replace(/[<>:"/\\|?*\x00-\x1f]/g, '-')
      .replace(/^\.+|[ .]+$/g, '')
      .slice(0, 120) || 'file'
  );
}
