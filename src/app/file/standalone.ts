// Capture the empty application before mounting React. No DOM state, old payload,
// recovery metadata or open forms can leak into the exported HTML.
let template = '';
export function captureShell() {
  const data = document.getElementById('data')!;
  const content = data.textContent?.trim();
  data.textContent = '__FAMILY_LIBRARY__';
  template = '<!doctype html>\n' + document.documentElement.outerHTML;
  data.textContent = '';
  return content;
}

export async function asHtml(bytes: Uint8Array) {
  const data = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(',')[1]);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(new Blob([bytes as BlobPart]));
  });
  return new TextEncoder().encode(template.replace('__FAMILY_LIBRARY__', () => data));
}
