import { ayarlariBaslat, ayarDegisince, ayarlar_, Ses, titret } from "./settings.js";
import {
  KATEGORI_ADLARI, ZORLUK_ADLARI, JOKER_SURE,
  sorulariSec, TekOyun, Zamanlayici, zamanlayiciKaydet, rekorAnahtari, onYukle,
} from "./game.js";
import { Duello } from "./duel.js";
import { Cevrimici, odaKoduAl } from "./cevrimici.js";
import { Grup, siralamaListesi, grupYeriOku } from "./grup.js";
import { destekBaslat, destekAc } from "./destek.js";
import { sayaciBaslat, olay } from "./sunucu.js";
import { ikon, adimCiz, sureYaz } from "./ikon.js";
import { puanYaz, soruGecisi, dokunusBaslat, kazananiKutla } from "./hareket.js";
import { kartCiz, enIyiKategori } from "./kart.js";
import {
  KATEGORILER, tercihOku, tercihYaz, gecmiseEkle, tekOyunKaydet, duelloKaydet, skorOku,
} from "./storage.js";

if (window.top !== window.self) {
  document.documentElement.hidden = true;
  try { window.top.location.href = window.location.href; } catch {}
}

const $ = (id) => document.getElementById(id);
const HARFLER = ["A", "B", "C", "D"];
const EKRANLAR = ["giris", "oyun", "duello", "cevrimici", "grup", "sonuc"];

let tercih = tercihOku();
let oyun = null;
let zaman = null;
let duello = null;
let cevrimici = null;
let grup = null;
let sonAyar = null;

function ekranGoster(ad) {
  for (const e of EKRANLAR) {
    const el = $("ekran-" + e);
    const aktif = e === ad;
    el.hidden = !aktif;
    el.classList.toggle("aktif", aktif);
  }
  document.body.classList.toggle("oyunda", ad !== "giris");
  document.body.classList.toggle("oynuyor", ad !== "giris" && ad !== "sonuc");
  document.body.classList.toggle("duelloda", ad === "duello");
  if (ad !== "sonuc") sonucDuzeni(false);
  if ($("kart").open) $("kart").close();
  window.scrollTo(0, 0);
  if (ad === "sonuc") $("sonuc-baslik").focus({ preventScroll: true });
}

function sonucDuzeni(grupMu) {
  $("ekran-sonuc").classList.toggle("grup-sonuc", grupMu);
  $("sonuc-ben").hidden = !grupMu;
  $("sonuc-detay").hidden = grupMu;
  $("sonuc-siralama").hidden = !grupMu;
  $("sonuc-bekle").hidden = true;
  $("sonuc-bas").className = "sonuc-bas";
  $("tekrar").hidden = false;
  $("tekrar").disabled = false;
  $("tekrar").textContent = "Tekrar Oyna";
}

const form = $("kurulum");

function formuDoldur(t) {
  form.querySelector(`input[name="mod"][value="${t.mod}"]`).checked = true;
  form.querySelectorAll('input[name="kategori"]').forEach((c) => { c.checked = t.kategoriler.includes(c.value); });
  form.karisik.checked = t.kategoriler.length === KATEGORILER.length;
  const sayi = form.querySelector(`input[name="sayi"][value="${t.sayi}"]`);
  if (sayi) sayi.checked = true;
  const z = form.querySelector(`input[name="zorluk"][value="${t.zorluk}"]`);
  if (z) z.checked = true;
  form.ad1.value = t.ad1;
  form.ad2.value = t.ad2;
  form.cad.value = t.cad || "";
  form.ckod.value = t.ckod || "";
  form.querySelector(`input[name="crol"][value="${t.crol || "kur"}"]`).checked = true;
  modDegisti();
}

function formuOku() {
  const kategoriler = [...form.querySelectorAll('input[name="kategori"]:checked')].map((c) => c.value);
  return {
    mod: form.querySelector('input[name="mod"]:checked')?.value || "tek",
    kategoriler,
    sayi: Number(form.querySelector('input[name="sayi"]:checked')?.value || 10),
    zorluk: form.querySelector('input[name="zorluk"]:checked')?.value || "karisik",
    ad1: form.ad1.value.trim().slice(0, 16),
    ad2: form.ad2.value.trim().slice(0, 16),
    cad: form.cad.value.trim().slice(0, 16),
    crol: form.querySelector('input[name="crol"]:checked')?.value || "kur",
    ckod: form.ckod.value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 6),
  };
}

function modDegisti() {
  const mod = form.querySelector('input[name="mod"]:checked')?.value;
  const katil = mod === "cevrimici" && form.querySelector('input[name="crol"]:checked')?.value === "katil";
  $("isimler").hidden = mod !== "duello";
  $("cevrimici-alan").hidden = mod !== "cevrimici";
  $("ckod-alan").hidden = !katil;
  $("kat-grup").hidden = katil;
  $("ayar-grup").hidden = katil;
  $("basla").textContent = mod === "duello" ? "Düelloyu Başlat" : mod === "cevrimici" ? (katil ? "Odaya Katıl" : "Oda Kur") : "Oyunu Başlat";
}

form.addEventListener("change", (e) => {
  const el = e.target;
  if (el.name === "mod" || el.name === "crol") modDegisti();
  if (el.name === "karisik") {
    form.querySelectorAll('input[name="kategori"]').forEach((c) => { c.checked = el.checked; });
    if (!el.checked) form.querySelector('input[name="kategori"][value="turkiye"]').checked = true;
  }
  if (el.name === "kategori") {
    const hepsi = [...form.querySelectorAll('input[name="kategori"]')].every((c) => c.checked);
    form.karisik.checked = hepsi;
  }
  $("kurulum-hata").textContent = "";
  urlGuncelle(formuOku());
});

form.addEventListener("submit", (e) => {
  e.preventDefault();
  Ses.hazirla();
  const t = formuOku();
  if (t.mod === "cevrimici" && t.crol === "katil") {
    if (t.ckod.length < 5) { $("kurulum-hata").textContent = "Oda kodunu eksiksiz yaz."; return; }
    if (t.ckod.length === 6 && !t.cad) { adIste(); return; }
    tercih = t;
    tercihYaz(t);
    if (t.ckod.length === 6) grupBaslat(t);
    else cevrimiciBaslat(t, null);
    return;
  }
  if (!t.kategoriler.length) {
    $("kurulum-hata").textContent = "En az bir kategori seçmelisin.";
    return;
  }
  if (t.mod === "cevrimici" && t.crol === "grup" && !t.cad) { adIste(); return; }
  tercih = t;
  tercihYaz(t);
  if (t.mod === "cevrimici" && t.crol === "grup") grupBaslat(t);
  else oyunuBaslat(t);
});

function adIste() {
  $("kurulum-hata").textContent = "Diğerlerinin seni tanıması için bir takma ad yaz.";
  form.cad.focus();
}

function urlOku() {
  const p = new URLSearchParams(location.search);
  const t = { ...tercih };
  let degisti = false;
  const kat = (p.get("kategori") || "").toLocaleLowerCase("tr");
  if (kat === "karisik" || kat === "hepsi") { t.kategoriler = [...KATEGORILER]; degisti = true; }
  else if (kat) {
    const liste = kat.split(",").filter((k) => KATEGORILER.includes(k));
    if (liste.length) { t.kategoriler = liste; degisti = true; }
  }
  const mod = p.get("mod");
  if (mod === "duello" || mod === "tek") { t.mod = mod; degisti = true; }
  const oda = (p.get("oda") || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (oda.length === 5 || oda.length === 6) { t.mod = "cevrimici"; t.crol = "katil"; t.ckod = oda; degisti = true; }
  const z = p.get("zorluk");
  if (["kolay", "orta", "zor", "karisik"].includes(z)) { t.zorluk = z; degisti = true; }
  const sayi = Number(p.get("sayi"));
  if ([10, 15, 20, 25].includes(sayi)) { t.sayi = sayi; degisti = true; }
  return { t, degisti };
}

function urlGuncelle(t) {
  try {
    const p = new URLSearchParams();
    if (t.mod === "duello") p.set("mod", "duello");
    if (t.kategoriler.length === KATEGORILER.length) p.set("kategori", "karisik");
    else if (t.kategoriler.length) p.set("kategori", t.kategoriler.join(","));
    const q = p.toString();
    history.replaceState(null, "", location.pathname + (q ? "?" + q : "") + location.hash);
  } catch {}
}

document.addEventListener("click", (e) => {
  const a = e.target.closest?.("a[data-kategori], a[data-mod]");
  if (!a) return;
  e.preventDefault();
  const t = formuOku();
  if (a.dataset.kategori) t.kategoriler = a.dataset.kategori === "karisik" ? [...KATEGORILER] : [a.dataset.kategori];
  if (a.dataset.mod) t.mod = a.dataset.mod;
  formuDoldur({ ...tercih, ...t });
  urlGuncelle(t);
  ekranGoster("giris");
  $("kurulum").scrollIntoView({ behavior: ayarlar_().azHareket ? "auto" : "smooth", block: "start" });
  $("basla").focus({ preventScroll: true });
});

async function oyunuBaslat(t) {
  sonAyar = t;
  const btn = $("basla");
  btn.disabled = true;
  btn.textContent = "Sorular hazırlanıyor…";
  try {
    const { sorular, yedek } = await sorulariSec({
      kategoriler: t.kategoriler, zorluk: t.zorluk, sayi: t.sayi, yedekSayi: t.mod === "tek" ? 4 : 0,
    });
    if (sorular.length < Math.min(t.sayi, 5)) throw new Error("Yetersiz soru");
    if (t.mod === "cevrimici") await cevrimiciBaslat(t, sorular);
    else if (t.mod === "duello") duelloBaslat(t, sorular);
    else tekBaslat(t, sorular, yedek);
  } catch (err) {
    $("kurulum-hata").textContent = navigator.onLine === false
      ? "İnternet yok ve bu kategori daha önce indirilmemiş. Bağlanınca tekrar dene."
      : "Sorular yüklenemedi. Sayfayı yenileyip tekrar dener misin?";
    ekranGoster("giris");
  } finally {
    btn.disabled = false;
    modDegisti();
  }
}

function tekBaslat(t, sorular, yedek) {
  oyun = new TekOyun({ sorular, yedek, sure: ayarlar_().sure });
  puanYaz($("puan"), 0, true);
  $("sure-kutu").classList.toggle("kapali", oyun.sure === 0);
  ekranGoster("oyun");
  soruGoster();
}

function soruGoster(gecisli = false) {
  if (gecisli) soruGecisi([$("soru-metin"), $("secenekler")], $("jokerler").hidden ? [$("jokerler")] : []);
  const s = oyun.mevcut;
  const n = oyun.sorular.length;
  $("soru-sira").textContent = `${oyun.indeks + 1} / ${n}`;
  adimCiz($("ilerleme"), oyun.indeks, n);
  const rozet = $("soru-rozet");
  rozet.textContent = `${KATEGORI_ADLARI[s.kategori]} · ${ZORLUK_ADLARI[s.zorluk]}`;
  rozet.style.setProperty("--k", `var(--kat-${s.kategori})`);
  $("soru-metin").textContent = s.soru;
  $("geri-bildirim").hidden = true;
  $("jokerler").hidden = false;

  const kutu = $("secenekler");
  kutu.replaceChildren(...s.secenekler.map((metin, i) => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "secenek";
    b.dataset.indeks = String(i);
    const h = document.createElement("span");
    h.className = "harf";
    h.textContent = HARFLER[i];
    h.setAttribute("aria-hidden", "true");
    const m = document.createElement("span");
    m.textContent = metin;
    b.setAttribute("aria-label", `${HARFLER[i]} şıkkı: ${metin}`);
    b.append(h, m);
    return b;
  }));

  zaman?.durdur();
  zaman = new Zamanlayici(oyun.sure, sureCiz, () => cevapIsle(-1));
  zamanlayiciKaydet(zaman);
  sureCiz(oyun.sure, 1);
  zaman.baslat();
  jokerleriGuncelle();
  $("soru-metin").focus({ preventScroll: true });
}

let sonTik = 0;
function sureCiz(kalan, oran) {
  if (!oyun.sure) return;
  const sn = Math.ceil(kalan);
  sureYaz($("sure"), [$("sure-yazi")], kalan, oran);
  if (kalan > 0 && sn <= 5 && sn !== sonTik) { sonTik = sn; Ses.tik(); }
  if (sn > 5) sonTik = 0;
}

$("secenekler").addEventListener("click", (e) => {
  const b = e.target.closest(".secenek");
  if (!b || b.disabled) return;
  cevapIsle(Number(b.dataset.indeks));
});

function cevapIsle(secim) {
  if (!oyun || oyun.cevaplandi) return;
  const oran = zaman && zaman.aktif ? zaman.kalan / zaman.toplam : 0;
  zaman?.durdur();
  const r = oyun.cevapla(secim, oran);
  if (!r) return;
  const butonlar = [...$("secenekler").children];
  butonlar.forEach((b, i) => {
    b.disabled = true;
    if (i === r.dogruIndeks) b.classList.add("dogru");
    else if (i === secim) b.classList.add("yanlis");
  });
  jokerleriGuncelle();

  const gb = $("geri-bildirim");
  const s = oyun.mevcut;
  gb.classList.toggle("olumlu", r.dogruMu);
  gb.classList.toggle("olumsuz", !r.dogruMu);
  if (r.dogruMu) {
    $("gb-baslik").textContent = r.seri >= 3 ? `Doğru! +${r.kazanc} puan · ${r.seri} seri ` : `Doğru! +${r.kazanc} puan`;
    if (r.seri >= 3) $("gb-baslik").append(ikon("alev"));
    puanYaz($("puan"), oyun.puan);
    Ses.dogru();
    titret(30);
  } else {
    $("gb-baslik").textContent = secim === -1
      ? `Süre doldu! Doğru cevap: ${s.secenekler[s.dogru]}`
      : `Yanlış. Doğru cevap: ${s.secenekler[s.dogru]}`;
    if (secim === -1) Ses.sureBitti(); else Ses.yanlis();
    titret([40, 40, 40]);
  }
  const acik = ayarlar_().aciklama ? s.aciklama : "";
  $("gb-aciklama").textContent = acik;
  $("gb-aciklama").hidden = !acik;
  $("sonraki").textContent = oyun.indeks + 1 >= oyun.sorular.length ? "Sonuçları Gör" : "Sonraki Soru";
  $("jokerler").hidden = true;
  gb.hidden = false;
  $("sonraki").focus({ preventScroll: true });
  gb.scrollIntoView({ block: "nearest", behavior: ayarlar_().azHareket ? "auto" : "smooth" });
}

$("sonraki").addEventListener("click", () => {
  if (!oyun) return;
  oyun.sonraki();
  if (oyun.bitti) tekBitir();
  else soruGoster(true);
});

$("soru-bildir").addEventListener("click", () => { if (oyun?.mevcut) destekAc(oyun.mevcut); });

function jokerleriGuncelle() {
  const kapali = !oyun || oyun.cevaplandi;
  $("joker-yari").disabled = kapali || !oyun.jokerler.yari;
  $("joker-pas").disabled = kapali || !oyun.jokerler.pas || !oyun.yedek.length;
  $("joker-sure").disabled = kapali || !oyun.jokerler.sure || !zaman?.aktif;
}

$("joker-yari").addEventListener("click", () => {
  const elenen = oyun?.yariYariya();
  if (!elenen) return;
  const butonlar = $("secenekler").children;
  elenen.forEach((i) => { butonlar[i].disabled = true; butonlar[i].classList.add("elendi"); });
  Ses.joker();
  jokerleriGuncelle();
});
$("joker-pas").addEventListener("click", () => {
  if (!oyun?.pas()) return;
  Ses.joker();
  soruGoster(true);
});
$("joker-sure").addEventListener("click", () => {
  if (!oyun?.ekSure()) return;
  zaman.ekle(JOKER_SURE);
  Ses.joker();
  jokerleriGuncelle();
});

document.addEventListener("keydown", (e) => {
  if ($("ekran-oyun").hidden || !oyun || e.altKey || e.ctrlKey || e.metaKey) return;
  if (document.querySelector("dialog[open]")) return;
  const tus = e.key.toLocaleLowerCase("tr");
  const i = ["1", "2", "3", "4"].indexOf(tus) !== -1 ? Number(tus) - 1 : ["a", "b", "c", "d"].indexOf(tus);
  if (i >= 0 && !oyun.cevaplandi) {
    const b = $("secenekler").children[i];
    if (b && !b.disabled) { e.preventDefault(); cevapIsle(i); }
  }
});

$("oyun-cik").addEventListener("click", () => {
  if (oyun && !oyun.bitti && oyun.kayit.length && !confirm("Oyundan çıkılsın mı? Bu oyunun puanı kaydedilmez.")) return;
  zaman?.durdur();
  oyun = null;
  girisDon();
});

function tekBitir() {
  zaman?.durdur();
  adimCiz($("ilerleme"), oyun.sorular.length, oyun.sorular.length);
  const t = sonAyar;
  const toplam = oyun.sorular.length;
  gecmiseEkle(oyun.sorulanlar());
  const { rekor, onceki } = tekOyunKaydet(rekorAnahtari(t.kategoriler, t.zorluk, t.sayi), oyun.puan, oyun.dogruSayisi, toplam);
  Ses.bitis();

  const oran = oyun.dogruSayisi / toplam;
  $("sonuc-ust").textContent = `${katMetni(t.kategoriler)} · ${ZORLUK_ADLARI[t.zorluk]} · ${toplam} soru`;
  sonucBaslik(oran === 1 ? "Kusursuz!" : oran >= 0.8 ? "Harika iş!" : oran >= 0.5 ? "Güzel oyun!" : "Bir tur daha?", oran === 1 && "kupa");
  $("sonuc-skor").replaceChildren(
    skorKutu(String(oyun.puan), "puan", rekor ? "lider" : ""),
    skorKutu(`${oyun.dogruSayisi}/${toplam}`, "doğru"),
    skorKutu(String(oyun.enUzunSeri), "en uzun seri"),
  );
  const kat = sonucKategori(oyun.kayit);
  $("sonuc-detay").textContent = rekor
    ? (onceki == null ? "Bu ayarlarla ilk rekorun kaydedildi." : `Yeni rekor! Önceki en iyi puanın ${onceki} idi.`)
    : `Bu ayarlardaki rekorun: ${skorOku().rekorlar[rekorAnahtari(t.kategoriler, t.zorluk, t.sayi)]?.puan ?? "-"}`;

  const yanlislar = oyun.kayit.filter((k) => !k.dogruMu);
  const liste = $("yanlis-liste");
  liste.replaceChildren(...yanlislar.map((k) => {
    const li = document.createElement("li");
    const b = document.createElement("b");
    b.textContent = k.soru.soru;
    const c = document.createElement("span");
    c.className = "cvp";
    c.textContent = "Doğru cevap: " + k.soru.secenekler[k.soru.dogru];
    li.append(b, c);
    if (k.soru.aciklama) {
      const a = document.createElement("div");
      a.className = "acik";
      a.textContent = k.soru.aciklama;
      li.append(a);
    }
    return li;
  }));
  $("gozden-gecir").hidden = !yanlislar.length;

  paylasimMetni = `KültüRo'da ${katMetni(t.kategoriler)} kategorisinde ${toplam} sorudan ${oyun.dogruSayisi} tanesini bildim ve ${oyun.puan} puan topladım! Sen kaç yaparsın?`;
  paylasimUrl = paylasimAdresi(t);
  kartVerisi = {
    tur: "tek", ust: $("sonuc-ust").textContent, buyuk: String(oyun.puan), birim: "puan", harita: oyun.kayit.map((k) => k.dogruMu),
    orta: `${toplam} soruda ${oyun.dogruSayisi} doğru`, kat, zemin: t.kategoriler.length === 1 ? t.kategoriler[0] : "", cagri: "Sen kaç yaparsın?",
    simge: KAT_SIMGE[kat?.id || (t.kategoriler.length === 1 && t.kategoriler[0])] || "zar",
  };
  $("paylas-bilgi").textContent = "";
  ekranGoster("sonuc");
  const puanEl = $("sonuc-skor").querySelector("b");
  puanEl.textContent = "0";
  puanYaz(puanEl, oyun.puan);
  istatistikYaz();
  olay({ t: "tek", soru: toplam, dogru: oyun.dogruSayisi });
}

const KAT_SIMGE = { turkiye: "ay-yildiz", dunya: "dunya", "hayvanlar-doga": "pati", "insan-bilim": "deney", "deniz-gokyuzu": "dalga" };

function sonucKategori(kayit) {
  const k = kayit?.length ? enIyiKategori(kayit) : null;
  const el = $("sonuc-kat");
  el.hidden = !k;
  if (!k) return null;
  k.ad = KATEGORI_ADLARI[k.id];
  const kare = document.createElement("i");
  kare.setAttribute("aria-hidden", "true");
  kare.append(ikon(KAT_SIMGE[k.id]));
  const yazi = document.createElement("span");
  const ad = document.createElement("b");
  ad.textContent = k.ad;
  yazi.append(k.tekMi ? "Kategori" : "En iyi kategorin", ad);
  const oran = document.createElement("span");
  oran.className = "sonuc-kat-oran";
  oran.textContent = `${k.dogru}/${k.toplam} doğru`;
  el.className = `sonuc-kat kat-${k.id}`;
  el.replaceChildren(kare, yazi, oran);
  return k;
}

function duelloKutusu(ad, puan, dogru, kat, ek) {
  const d = skorKutu(String(puan), ad, ek);
  const alt = document.createElement("span");
  alt.className = "skor-alt";
  alt.textContent = `${dogru} doğru`;
  d.append(alt);
  if (kat && !kat.tekMi) {
    const k = document.createElement("span");
    k.className = "skor-alt";
    k.textContent = `En iyi: ${KATEGORI_ADLARI[kat.id]}`;
    d.append(k);
  }
  return d;
}

function sonucBaslik(metin, ad) {
  $("sonuc-baslik").replaceChildren(metin, ...(ad ? [ikon(ad)] : []));
}

function skorKutu(deger, etiket, ek = "", ad = "") {
  const d = document.createElement("div");
  d.className = "skor-kutu " + ek;
  const b = document.createElement("b");
  b.textContent = deger;
  const s = document.createElement("small");
  if (ad) s.append(ikon(ad));
  s.append(etiket);
  d.append(b, s);
  return d;
}

function katMetni(k) {
  return k.length === KATEGORILER.length ? "Karışık" : k.length === 1 ? KATEGORI_ADLARI[k[0]] : `${k.length} kategori`;
}

function duelloBaslat(t, sorular) {
  const adlar = [t.ad1 || "Mavi", t.ad2 || "Turuncu"];
  ekranGoster("duello");
  duello = new Duello({
    sorular,
    adlar,
    sure: ayarlar_().sure,
    bitti: duelloBitir,
  });
  duello.baslat();
}

function duelloBitir(r) {
  duello = null;
  gecmiseEkle(r.sorular);
  duelloKaydet();
  const [p1, p2] = r.puan;
  const kazanan = p1 === p2 ? -1 : p1 > p2 ? 0 : 1;
  $("sonuc-ust").textContent = `Düello · ${katMetni(sonAyar.kategoriler)} · ${r.toplam} soru`;
  sonucBaslik(kazanan === -1 ? "Berabere!" : `${r.adlar[kazanan]} kazandı!`, kazanan === -1 ? "esit" : "kupa");
  $("sonuc-skor").replaceChildren(...[0, 1].map((o) => duelloKutusu(
    r.adlar[o], r.puan[o], r.dogru[o], enIyiKategori(r.kayit[o]), (o ? "turuncu" : "mavi") + (kazanan === o ? " lider" : ""),
  )));
  $("sonuc-detay").textContent = r.bos ? `Kimsenin bilemediği: ${r.bos} soru` : "";
  sonucKategori(null);
  kartVerisi = { tur: "duello", adlar: r.adlar, puan: r.puan, dogru: r.dogru, toplam: r.toplam, kazanan };
  $("gozden-gecir").hidden = true;
  paylasimMetni = kazanan === -1
    ? `KültüRo düellosunda ${p1}-${p2} berabere kaldık! Sıra sende.`
    : `KültüRo düellosunda ${r.adlar[kazanan]} ${Math.max(p1, p2)}-${Math.min(p1, p2)} kazandı! Sıra sende.`;
  paylasimUrl = paylasimAdresi(sonAyar);
  $("paylas-bilgi").textContent = "";
  const ters = kazanan === 1 && ayarlar_().duelloCevir && !matchMedia("(orientation: landscape) and (min-width: 700px)").matches;
  ekranGoster("sonuc");
  duelloKutla(kazanan, `${r.adlar[kazanan]} kazandı!`, kazanan === 0, ters);
  istatistikYaz();
  olay({ t: "duello", soru: r.toplam });
}

function duelloKutla(kazanan, ad, alttan, ters = false) {
  if (kazanan === -1) return;
  const renkSinifi = kazanan === 0 ? "mavi" : "turuncu";
  $("sonuc-bas").className = `sonuc-bas kazanan ${renkSinifi}`;
  titret([30, 60, 30]);
  kazananiKutla({ ad, renkSinifi, alttan, ters, hedef: $("sonuc-bas") });
}

async function cevrimiciBaslat(t, sorular) {
  sonAyar = t;
  let kod = t.ckod;
  if (t.crol === "kur") {
    try { kod = await odaKoduAl(); }
    catch { $("kurulum-hata").textContent = "Sunucuya bağlanılamadı. İnternetini kontrol edip tekrar dene."; ekranGoster("giris"); return; }
  }
  cevrimici?.temizle();
  cevrimici = new Cevrimici({
    rol: t.crol,
    kod,
    ad: t.cad || (t.crol === "kur" ? "Oyuncu 1" : "Oyuncu 2"),
    sorular,
    ayar: { kategoriler: t.kategoriler, zorluk: t.zorluk, sure: ayarlar_().sure || 20 },
    bitti: cevrimiciBitir,
    hata: (m) => {
      cevrimici = null;
      ekranGoster("giris");
      formuDoldur(tercih);
      $("kurulum-hata").textContent = m;
    },
  });
  $("c-paylas-bilgi").textContent = "";
  ekranGoster("cevrimici");
  cevrimici.baslat();
}

function cevrimiciBitir(r) {
  cevrimici = null;
  if (r.sorular?.length) gecmiseEkle(r.sorular.filter(Boolean));
  const [p1, p2] = r.puan;
  const kazanan = r.ayrildi ? 0 : p1 === p2 ? -1 : p1 > p2 ? 0 : 1;
  $("sonuc-ust").textContent = `Çevrim içi düello · ${r.toplam} soru`;
  sonucBaslik(
    r.ayrildi ? `${r.adlar[1]} oyundan ayrıldı` : kazanan === -1 ? "Berabere!" : kazanan === 0 ? "Kazandın!" : `${r.adlar[1]} kazandı`,
    !r.ayrildi && (kazanan === -1 ? "esit" : kazanan === 0 && "kupa"),
  );
  $("sonuc-skor").replaceChildren(...[0, 1].map((o) => duelloKutusu(
    r.adlar[o], r.puan[o], r.dogru[o], null, (o ? "turuncu" : "mavi") + (kazanan === o ? " lider" : ""),
  )));
  $("sonuc-detay").textContent = r.ayrildi ? "Rakibin ayrıldığı için maçı sen kazandın." : "";
  sonucKategori(r.kayit);
  kartVerisi = { tur: "duello", adlar: r.adlar, puan: r.puan, dogru: r.dogru, toplam: r.toplam, kazanan };
  $("gozden-gecir").hidden = true;
  paylasimMetni = kazanan === -1
    ? `KültüRo'da çevrim içi düelloda ${p1}-${p2} berabere kaldık!`
    : `KültüRo'da çevrim içi düelloda ${r.adlar[kazanan]} ${Math.max(p1, p2)}-${Math.min(p1, p2)} kazandı!`;
  paylasimUrl = new URL("./", location.href).toString();
  $("paylas-bilgi").textContent = "";
  ekranGoster("sonuc");
  if (kazanan === 0 && !r.ayrildi) {
    Ses.bitis();
    duelloKutla(0, "Kazandın!", true);
  }
  istatistikYaz();
}

async function grupBaslat(t) {
  sonAyar = t;
  const btn = $("basla");
  btn.disabled = true;
  let kod = t.ckod;
  try {
    if (t.crol === "grup") kod = await odaKoduAl(true);
  } catch {
    $("kurulum-hata").textContent = "Sunucuya bağlanılamadı. İnternetini kontrol edip tekrar dene.";
    return;
  } finally {
    btn.disabled = false;
  }
  grup?.temizle();
  grup = new Grup({
    rol: t.crol,
    kod,
    ad: t.cad,
    ayar: { kategoriler: t.kategoriler, zorluk: t.zorluk, sayi: t.sayi, sure: ayarlar_().sure || 20 },
    bitti: grupBitir,
    hata: (m) => {
      grup = null;
      urlGuncelle(tercih);
      girisDon();
      $("kurulum-hata").textContent = m;
    },
    lobi: () => {
      $("g-paylas-bilgi").textContent = "";
      ekranGoster("grup");
    },
    kurucuDegisti: grupTekrar,
    odaKapandi: (m) => {
      grup = null;
      tercih = { ...tercih, mod: "cevrimici", crol: "grup", ckod: "" };
      urlGuncelle(tercih);
      $("sonuc-bekle").textContent = m;
      $("sonuc-bekle").hidden = false;
      $("tekrar").textContent = "Yeni Oda Kur";
      $("tekrar").disabled = false;
      $("tekrar").hidden = false;
    },
  });
  $("g-paylas-bilgi").textContent = "";
  try { history.replaceState(null, "", location.pathname + "?oda=" + kod); } catch {}
  ekranGoster("grup");
  grup.baslat();
}

function grupTekrar(kurucu) {
  $("tekrar").hidden = !kurucu;
  $("tekrar").disabled = false;
  $("tekrar").textContent = "Aynı Grupla Tekrar Oyna";
  $("sonuc-bekle").textContent = "Kurucu yeni oyunu açınca odaya kendiliğinden dönersin.";
  $("sonuc-bekle").hidden = kurucu;
}

function grupBitir(r) {
  if (r.sorular.length) gecmiseEkle(r.sorular);
  Ses.bitis();
  const ben = r.siralama.find((p) => p.no === r.sen);
  $("sonuc-ust").textContent = `Grup oyunu · ${r.siralama.length} kişi · ${r.toplam} soru`;
  sonucBaslik(ben.sira === 1 ? "Birinci oldun!" : `${ben.sira}. oldun`, ben.sira === 1 && "kupa");
  $("sonuc-skor").replaceChildren(...r.siralama.slice(0, 3).map((p) => skorKutu(String(p.puan), `${p.sira}. ${p.ad}`, p.no === r.sen ? "lider" : "", "madalya")));
  const kat = sonucKategori(r.kayit.length === r.toplam ? r.kayit : null);
  kartVerisi = {
    tur: "grup", ust: `Grup oyunu · ${r.siralama.length} kişi arasında`, buyuk: `${ben.sira}.`, birim: "oldum", harita: kat ? r.kayit.map((k) => k.dogruMu) : [],
    orta: `${ben.puan} puan, ${ben.dogru} doğru`, kat, cagri: "Sen kaçıncı olursun?", simge: ben.sira <= 3 ? "kupa" : KAT_SIMGE[kat?.id] || "zar",
  };
  $("sonuc-ben").textContent = `${r.toplam} sorudan ${ben.dogru} doğru, ${ben.puan} puan.`;
  $("sonuc-siralama").replaceChildren(...siralamaListesi(r.siralama.slice(3), r.sen));
  $("gozden-gecir").hidden = true;
  paylasimMetni = `KültüRo'da ${r.siralama.length} kişilik yarışmada ${ben.puan} puanla ${ben.sira}. oldum!`;
  paylasimUrl = new URL("./", location.href).toString();
  $("paylas-bilgi").textContent = "";
  ekranGoster("sonuc");
  sonucDuzeni(true);
  grupTekrar(r.kurucu);
  istatistikYaz();
}

$("g-cik").addEventListener("click", () => {
  if (!grup) return;
  if (!confirm(grup.oyunda ? "Oyundan çıkılsın mı? Geri dönemezsin." : "Odadan çıkılsın mı?")) return;
  grup?.cik();
  grup = null;
  urlGuncelle(tercih);
  girisDon();
});

$("g-paylas").addEventListener("click", () => odaPaylas($("g-kod").textContent, "g-paylas-bilgi", "KültüRo'da odama katıl, birlikte yarışalım!"));

function cevrimiciCik() {
  if (!cevrimici) return;
  if (!$("c-oyun").hidden && !confirm("Düellodan çıkılsın mı? Rakibin kazanmış sayılır.")) return;
  cevrimici.temizle();
  cevrimici = null;
  girisDon();
}
$("c-cik").addEventListener("click", cevrimiciCik);

$("c-paylas").addEventListener("click", () => odaPaylas($("c-kod").textContent, "c-paylas-bilgi", "KültüRo'da benimle düello yap!"));

async function odaPaylas(kod, bilgiId, cagri) {
  const url = new URL("./?oda=" + kod, location.href).toString();
  const metin = `${cagri} Oda kodu: ${kod}`;
  const bilgi = $(bilgiId);
  try {
    if (navigator.share) { await navigator.share({ title: "KültüRo", text: metin, url }); return; }
    await navigator.clipboard.writeText(`${metin} ${url}`);
    bilgi.textContent = "Bağlantı panoya kopyalandı.";
  } catch (e) {
    if (e?.name !== "AbortError") bilgi.textContent = url;
  }
}

function duelloCik() {
  if (!duello) return;
  if (!confirm("Düellodan çıkılsın mı? Puanlar silinir.")) { duello.devam(); return; }
  duello.temizle();
  duello = null;
  girisDon();
}
$("duello-cik").addEventListener("click", duelloCik);
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && !e.repeat && !document.querySelector("dialog[open]")) duelloCik();
});

let paylasimMetni = "";
let paylasimUrl = "";
let kartVerisi = null;
let kartDosyasi = null;

function paylasimAdresi(t) {
  const u = new URL(location.pathname, location.origin);
  if (t.mod === "duello") u.searchParams.set("mod", "duello");
  u.searchParams.set("kategori", t.kategoriler.length === KATEGORILER.length ? "karisik" : t.kategoriler.join(","));
  return u.toString();
}

$("paylas").addEventListener("click", async () => {
  const veri = kartVerisi;
  if (!veri) return;
  kartDosyasi = null;
  $("kart-bilgi").textContent = "Görsel hazırlanıyor…";
  $("kart-resim").removeAttribute("src");
  $("kart-paylas").hidden = $("kart-indir").hidden = true;
  $("kart").showModal();
  try {
    const { adres, dosya } = await kartCiz(veri);
    if (veri !== kartVerisi) return;
    kartDosyasi = dosya;
    const olur = !!navigator.canShare?.({ files: [dosya] });
    $("kart-resim").src = adres;
    $("kart-resim").alt = `Paylaşım görseli. ${paylasimMetni}`;
    $("kart-paylas").hidden = !olur;
    $("kart-indir").hidden = false;
    $("kart-indir").classList.toggle("buton-ana", !olur);
    $("kart-bilgi").textContent = olur ? "" : "Görseli indirip hikâyene ya da sohbete ekleyebilirsin.";
  } catch {
    $("kart-bilgi").textContent = "Görsel hazırlanamadı. Sonucu metin olarak gönderebilirsin.";
  }
});

$("kart-paylas").addEventListener("click", async () => {
  if (!kartDosyasi) return;
  try { await navigator.share({ files: [kartDosyasi] }); }
  catch (e) { if (e?.name !== "AbortError") $("kart-bilgi").textContent = "Görsel paylaşılamadı. İndirip kendin ekleyebilirsin."; }
});

$("kart-indir").addEventListener("click", () => {
  if (!kartDosyasi) return;
  const a = document.createElement("a");
  a.href = URL.createObjectURL(kartDosyasi);
  a.download = kartDosyasi.name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
  $("kart-bilgi").textContent = "Görsel indirildi.";
});

$("kart-kapat").addEventListener("click", () => $("kart").close());

$("kart-metin").addEventListener("click", async () => {
  const bilgi = $("kart-bilgi");
  try {
    if (navigator.share) {
      await navigator.share({ title: "KültüRo", text: paylasimMetni, url: paylasimUrl });
      return;
    }
    await navigator.clipboard.writeText(`${paylasimMetni} ${paylasimUrl}`);
    bilgi.textContent = "Sonuç panoya kopyalandı.";
  } catch (e) {
    if (e?.name !== "AbortError") bilgi.textContent = "Paylaşım bu tarayıcıda desteklenmiyor.";
  }
});
$("tekrar").addEventListener("click", () => {
  if (grup) {
    if (grup.yeniden()) $("tekrar").disabled = true;
    else $("paylas-bilgi").textContent = "Bağlantı yenileniyor, birkaç saniye sonra tekrar dene.";
    return;
  }
  if (!sonAyar) return;
  if (sonAyar.mod === "cevrimici") { girisDon(); return; }
  Ses.hazirla();
  oyunuBaslat(sonAyar);
});
$("menuye-don").addEventListener("click", () => {
  if (grup) {
    grup.cik();
    grup = null;
    urlGuncelle(tercih);
  }
  girisDon();
});

function girisDon() {
  ekranGoster("giris");
  formuDoldur(tercih);
  istatistikYaz();
}

function istatistikYaz() {
  const s = skorOku();
  const el = $("istatistik");
  if (!s.oyun && !s.duello) { el.textContent = "Üyelik yok, reklam yok. Sadece sen ve sorular."; return; }
  const parca = [];
  if (s.oyun) parca.push(`${s.oyun} oyun`);
  if (s.soru) parca.push(`%${Math.round((s.dogru / s.soru) * 100)} doğru`);
  if (s.duello) parca.push(`${s.duello} düello`);
  el.textContent = "Bu cihazda: " + parca.join(" · ");
}

function baslangic() {
  ayarlariBaslat();
  ayarDegisince(() => istatistikYaz());
  const { t, degisti } = urlOku();
  formuDoldur(t);
  if (degisti) tercih = t;
  istatistikYaz();
  onYukle(t.kategoriler);
  sayaciBaslat();
  destekBaslat();
  dokunusBaslat();
  if (t.crol === "katil" && grupYeriOku(t.ckod)) grupBaslat(t);

  window.addEventListener("pageshow", (e) => { if (e.persisted && !grup) girisDon(); });

  if ("serviceWorker" in navigator && location.protocol !== "file:") {
    window.addEventListener("load", () => {
      navigator.serviceWorker.register("sw.js").catch(() => {});
    });
  }
}

baslangic();
