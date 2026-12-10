// Lists photos in the public tournament Drive folder (and its day subfolders)
// by reading Drive's public embedded folder view — no API key needed.
// ponytail: scrapes Drive's HTML; switch to Drive API + key if Google changes the markup.
const GALLERY_FOLDER_ID = "1VXOY26pKW2WLvpjMpOB0qOdFwTXX1VIM";

const IMAGE_TYPES = /type\/image\/(jpeg|png|heic|heif|webp)/;

async function listFolder(id: string, depth: number): Promise<string[]> {
  const res = await fetch(`https://drive.google.com/embeddedfolderview?id=${id}`);
  if (!res.ok) return [];
  const html = await res.text();
  const ids: string[] = [];
  const subfolders: string[] = [];
  for (const entry of html.split('class="flip-entry"').slice(1)) {
    const folder = entry.match(/drive\/folders\/([\w-]+)/);
    if (folder) subfolders.push(folder[1]);
    else if (IMAGE_TYPES.test(entry)) {
      const file = entry.match(/file\/d\/([\w-]+)/);
      if (file) ids.push(file[1]);
    }
  }
  if (depth > 0) {
    const nested = await Promise.all(subfolders.map((f) => listFolder(f, depth - 1)));
    ids.push(...nested.flat());
  }
  return ids;
}

export async function GET() {
  const ids = await listFolder(GALLERY_FOLDER_ID, 2).catch(() => []);
  return Response.json(
    { ids },
    { headers: { "Cache-Control": "public, s-maxage=300, stale-while-revalidate=3600" } },
  );
}
