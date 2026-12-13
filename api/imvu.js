// Vercel Serverless Function → https://domainmu/api/imvu
// Mengambil produk dari pencarian katalog IMVU di sisi server (browser tidak bisa, diblokir CORS).
// Hasilnya di-cache 30 menit supaya IMVU tidak dibanjiri request.

// Kreator yang ditampilkan. ID = angka setelah "manufacturers_id=" pada link toko kreator di IMVU.
const CREATORS = [
  { id: "169961820" }, // Kugo
  { id: "353821255" }, // M4AD
  { id: "290045234" }, //  Uap
  { id: "73717541" }, //  SBY
  { id: "272242282" }, //  HALFNAKED
];
const PER_CREATOR = 25; // produk per kreator (maksimal 25)
const SORT = "newest";    // pilih salah satu kunci di SORTS
const SORTS = {
  best: {},                                                    // urutan bawaan IMVU (Best Match)
  newest: { quickfind: "new", sort: "id", sortorder: "desc" }, // terbaru
  // Urutan lain (mis. Avg. User Rating): pilih di halaman IMVU, lalu salin nilai quickfind/sort/sortorder dari URL-nya ke sini.
};

const dec = s => s
  .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
  .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n))
  .replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'")
  .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");

function parse(html) {
  const re = /shop\/product\.php\?products_id=(\d+)/g, pos = [], seen = new Set();
  let m;
  while ((m = re.exec(html))) {
    if (!seen.has(m[1])) { seen.add(m[1]); pos.push([m[1], Math.max(0, html.lastIndexOf("<a", m.index))]); }
  }
  return pos.map(([id, s], k) => {
    const c = html.slice(s, k + 1 < pos.length ? pos[k + 1][1] : s + 6000);
    const t = (c.match(/title="([^"]+)"/) || c.match(/alt="([^"]+)"/) || [])[1];
    const image = (c.match(/https:\/\/userimages[^"'\s)]+\.(?:gif|png|jpe?g)/i) || [])[0] || "";
    const creator = (c.match(/manufacturers_id=(\d+)/) || [])[1];
    const after = (c.match(/manufacturers_id=\d+[^>]*>[^<]*<\/a>([\s\S]{0,400})/) || [])[1] || "";
    const p = after.replace(/<[^>]+>/g, " ").match(/\b(\d[\d,]*)\b/);
    return t && {
      id, creator, by: dec(((c.match(/manufacturers_id=\d+[^>]*>([^<]*)<\/a>/) || [])[1] || "").trim()), name: dec(t), platform: "imvu",
      price: p ? p[1].replace(/,/g, "") + " Credits" : "",
      url: "https://www.imvu.com/shop/product.php?products_id=" + id,
      image, status: "live"
    };
  }).filter(Boolean);
}

async function fetchCreator({ id }) {
  const u = "https://www.imvu.com/shop/web_search.php?" + new URLSearchParams({
    manufacturers_id: id, page: "1", offset: "25", ...SORTS[SORT]
  });
  try {
    const r = await fetch(u, {
      headers: { "user-agent": "Mozilla/5.0 (compatible; SND-Marketplace/1.0)", "accept-language": "en" },
      signal: AbortSignal.timeout(8000)
    });
    return r.ok ? parse(await r.text()).slice(0, PER_CREATOR) : [];
  } catch { return []; }
}

module.exports = async (req, res) => {
  // semua kreator diambil paralel
  const all = (await Promise.all(CREATORS.map(fetchCreator))).flat();
  if (!all.length) return res.status(502).json([]); // gagal / format halaman berubah: jangan di-cache
  const out = [...new Map(all.map(i => [i.id, i])).values()].map(({ creator, ...i }) => ({ ...i, cid: creator }));
  res.setHeader("Cache-Control", "s-maxage=1800, stale-while-revalidate=86400");
  res.status(200).json(out);
};
