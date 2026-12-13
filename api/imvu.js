// Vercel Serverless Function → https://domainmu/api/imvu
// Mengambil produk dari katalog IMVU di sisi server (browser tidak bisa, diblokir CORS).
// Hasilnya di-cache 30 menit supaya IMVU tidak dibanjiri request.

// Kreator yang ditampilkan: cukup tulis username IMVU-nya (huruf besar/kecil bebas).
// Kalau ada username yang tidak ketemu, pakai bentuk { id: "ANGKA" } untuk kreator itu
// (ANGKA = angka setelah "manufacturers_id=" di URL toko kreator, atau lihat field "cid" di hasil /api/imvu).
const CREATORS = ["Kugo", "M4AD", "UAP", "SBY", "Erry", "HALFNAKED"];
const PER_CREATOR = 25; // produk per kreator (maksimal 25)
const SORT = "newest";  // pilih salah satu kunci di SORTS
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
    // username kreator: link manufacturers_id pertama yang benar-benar berisi teks (bukan link gambar kosong)
    const by = dec((([...c.matchAll(/manufacturers_id=\d+[^>]*>\s*([^<\s][^<]*)<\/a>/g)][0]) || [])[1] || "").trim();
    const after = (c.match(/manufacturers_id=\d+[^>]*>[^<]*<\/a>([\s\S]{0,400})/) || [])[1] || "";
    const p = after.replace(/<[^>]+>/g, " ").match(/\b(\d[\d,]*)\b/);
    return t && {
      id, creator, by, name: dec(t), platform: "imvu",
      price: p ? p[1].replace(/,/g, "") + " Credits" : "",
      url: "https://www.imvu.com/shop/product.php?products_id=" + id,
      image, status: "live"
    };
  }).filter(Boolean);
}

const BASE = "https://www.imvu.com/shop/web_search.php?";
const HEADERS = { "user-agent": "Mozilla/5.0 (compatible; SND-Marketplace/1.0)", "accept-language": "en" };
const idCache = new Map(); // username -> ID kreator, bertahan selama fungsi masih "hangat"

async function getHtml(params) {
  try {
    const r = await fetch(BASE + new URLSearchParams(params), { headers: HEADERS, signal: AbortSignal.timeout(6000) });
    return r.ok ? await r.text() : "";
  } catch { return ""; }
}

// username -> ID: cari username di katalog, lalu ambil produk yang nama kreatornya sama persis
async function resolveId(name) {
  const key = name.toLowerCase();
  if (idCache.has(key)) return idCache.get(key);
  const pages = await Promise.all([1, 2, 3].map(page =>
    getHtml({ keywords: name, within: "all_products", offset: "25", page: String(page) })));
  for (const html of pages) {
    const hit = parse(html).find(i => i.creator && i.by.toLowerCase() === key);
    if (hit) { idCache.set(key, hit.creator); return hit.creator; }
  }
  return null;
}

async function fetchCreator(c) {
  const label = String((c && (c.name || c.id)) || c);
  const id = (c && c.id) || (/^\d+$/.test(c) ? c : await resolveId(String((c && c.name) || c)));
  if (!id) return { label, items: [] };
  const html = await getHtml({ manufacturers_id: id, page: "1", offset: "25", ...SORTS[SORT] });
  return { label, items: parse(html).slice(0, PER_CREATOR) };
}

module.exports = async (req, res) => {
  // semua kreator diambil paralel
  const results = await Promise.all(CREATORS.map(fetchCreator));
  const all = results.flatMap(r => r.items);
  if (!all.length) return res.status(502).json([]); // gagal / format halaman berubah: jangan di-cache

  const out = [...new Map(all.map(i => [i.id, i])).values()].map(({ creator, ...i }) => ({ ...i, cid: creator }));

  // kalau ada kreator yang gagal diambil, cache pendek saja supaya cepat dicoba lagi
  const failed = results.filter(r => !r.items.length).map(r => r.label);
  if (failed.length) {
    res.setHeader("X-Unresolved", encodeURIComponent(failed.join(",")));
    res.setHeader("Cache-Control", "s-maxage=60, stale-while-revalidate=300");
  } else {
    res.setHeader("Cache-Control", "s-maxage=1800, stale-while-revalidate=86400");
  }
  res.status(200).json(out);
};
