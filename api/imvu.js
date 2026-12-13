// Vercel Serverless Function → https://domainmu/api/imvu
// Mengambil produk dari pencarian katalog IMVU di sisi server (browser tidak bisa, diblokir CORS).
// Hasilnya di-cache 30 menit supaya IMVU tidak dibanjiri request.

const KEYWORDS = "snapdrunk"; // kata kunci pencarian di katalog IMVU
const CREATORS = [];          // opsional: batasi ke ID kreator, mis. ["353821255"]. Kosong = semua hasil
const PAGES = 20;              // jumlah halaman yang diambil (25 produk per halaman)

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

async function fetchPage(p) {
  const u = "https://www.imvu.com/shop/web_search.php?" + new URLSearchParams({
    keywords: KEYWORDS, within: "all_products", quickfind: "new", sort: "id", sortorder: "desc",
    derivable: "0", derived_from: "0", product_rating: "0", offset: "25", page: String(p)
  });
  try {
    const r = await fetch(u, {
      headers: { "user-agent": "Mozilla/5.0 (compatible; SND-Marketplace/1.0)", "accept-language": "en" },
      signal: AbortSignal.timeout(8000)
    });
    return r.ok ? parse(await r.text()) : [];
  } catch { return []; }
}

module.exports = async (req, res) => {
  // semua halaman diambil paralel supaya cepat
  let all = (await Promise.all(Array.from({ length: PAGES }, (_, k) => fetchPage(k + 1)))).flat();
  if (!all.length) return res.status(502).json([]); // gagal / format halaman berubah: jangan di-cache
  if (CREATORS.length) all = all.filter(i => CREATORS.includes(i.creator));
  all = [...new Map(all.map(i => [i.id, i])).values()].map(({ creator, ...i }) => i);
  res.setHeader("Cache-Control", "s-maxage=1800, stale-while-revalidate=86400");
  res.status(200).json(all);
};
