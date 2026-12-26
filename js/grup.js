import { kategoriYukle, Zamanlayici, zamanlayiciKaydet, KATEGORI_ADLARI, ZORLUK_ADLARI } from "./game.js";
import { Ses, titret, ayarlar_ } from "./settings.js";
import { gecmiseEkle, gecmisPaketi } from "./storage.js";
import { BAGLANTI_MESAJ, baglantiYoklat, olay } from "./sunucu.js";
import { OyunSoketi } from "./soket.js";
import { ikon, adimCiz, sureYaz } from "./ikon.js";
import { puanYaz, soruGecisi } from "./hareket.js";

const HARFLER = ["A", "B", "C", "D"];
const ONEK = { tr: "turkiye", dn: "dunya", hd: "hayvanlar-doga", ib: "insan-bilim", dg: "deniz-gokyuzu" };
const YER = "kulturo:grup";
const DENEME = 8;
const $ = (id) => document.getElementById(id);

function oge(etiket, sinif, metin) {
  const e = document.createElement(etiket);
  if (sinif) e.className = sinif;
  if (metin !== undefined) e.textContent = metin;
  return e;
}

export function grupYeriOku(kod) {
  try {
    const v = JSON.parse(sessionStorage.getItem(YER));
    return v && v.kod === kod && typeof v.anahtar === "string" ? v.anahtar : "";
  } catch { return ""; }
}

function grupYeriYaz(v) {
  try { v ? sessionStorage.setItem(YER, JSON.stringify(v)) : sessionStorage.removeItem(YER); } catch {}
}

export function siralamaListesi(liste, sen) {
  return liste.map((p) => {
    const li = oge("li", "g-satir" + (p.no === sen ? " sen" : ""));
    li.append(oge("span", "g-sira", String(p.sira)), oge("span", "g-ad", p.ad + (p.no === sen ? " (sen)" : "")), oge("strong", "", String(p.puan)));
    return li;
  });
}

export class Grup {
  constructor({ rol, kod, ad, ayar, bitti, hata, lobi, kurucuDegisti, odaKapandi }) {
    Object.assign(this, { rol, kod, ad, ayar, bittiFn: bitti, hataFn: hata, lobiFn: lobi, kurucuFn: kurucuDegisti, odaKapandiFn: odaKapandi });
    this.bitti = false;
    this.anahtar = rol === "katil" ? grupYeriOku(kod) : "";
    this.sen = 0;
    this.deneme = 0;
    this.ilkDeneme = 0;
    this.sorular = [];
    this.kayit = [];
    this.indeks = -1;
    this.sira = null;
    this.cevaplandi = true;
    this.kapandi = false;
    this._tus = this._tus.bind(this);
    this._tik = this._tik.bind(this);
    this._kisiTik = this._kisiTik.bind(this);
    this._baslat = () => this._gonder({ t: "baslat" });
    this._kilit = (e) => this._gonder({ t: "kilit", k: e.target.checked });
  }

  baslat() {
    $("g-lobi").hidden = false;
    $("g-oyun").hidden = true;
    $("g-ilerleme").replaceChildren();
    puanYaz($("g-puan"), 0, true);
    $("g-kod").textContent = this.kod;
    $("g-kisiler").replaceChildren();
    $("g-sayi").textContent = "";
    $("g-ayar").textContent = "";
    $("g-kurucu").hidden = true;
    $("g-kilit").checked = false;
    this._durum(this.rol === "grup" ? "Oda kuruluyor…" : "Odaya bağlanılıyor…");
    $("g-secenekler").addEventListener("click", this._tik);
    $("g-kisiler").addEventListener("click", this._kisiTik);
    $("g-baslat").addEventListener("click", this._baslat);
    $("g-kilit").addEventListener("change", this._kilit);
    document.addEventListener("keydown", this._tus);
    this._baglan();
  }

  _baglan() {
    if (this.kapandi) return;
    this.acildi = false;
    const ws = new OyunSoketi(`/grup/${this.kod}`);
    this.ws = ws;
    ws.addEventListener("open", () => {
      if (this.ws !== ws) return;
      this.acildi = true;
      if (this.anahtar) this._gonder({ t: "don", anahtar: this.anahtar });
      else if (this.rol === "grup") this._gonder({ t: "kur", ad: this.ad, ayar: this.ayar, gor: gecmisPaketi() });
      else this._gonder({ t: "katil", ad: this.ad, gor: gecmisPaketi() });
      clearInterval(this.ping);
      this.ping = setInterval(() => this._gonder({ t: "ping" }), 25_000);
    });
    ws.addEventListener("message", (e) => {
      if (this.ws !== ws || this.kapandi) return;
      let m;
      try { m = JSON.parse(e.data); } catch { return; }
      this._mesaj(m);
    });
    ws.addEventListener("close", (e) => {
      if (this.ws === ws) this._koptu(e.code);
    });
  }

  async _ilkHata(kapanis) {
    if (this.kapandi) return;
    if (kapanis === 1008) return this._hata("Oda şu an çok yoğun. Birkaç saniye sonra tekrar dene.");
    const acildi = this.acildi;
    this._durum("Bağlantı kontrol ediliyor…");
    const { durum, sonuc } = await baglantiYoklat(`/grup/${this.kod}`);
    if (this.kapandi) return;
    if (!acildi && (sonuc === "engel" || sonuc === "internet") && this.ilkDeneme < 2) {
      this.ilkDeneme += 1;
      this._durum("Bağlanılamadı, yeniden deneniyor…", "olumsuz");
      this.tekrar = setTimeout(() => this._baglan(), 800 * this.ilkDeneme);
      return;
    }
    if (sonuc !== "yok") olay({ t: "baglanti", tur: "grup", acildi, kapanis, durum, deneme: this.ilkDeneme });
    this._hata(BAGLANTI_MESAJ[sonuc]);
  }

  _koptu(kapanis) {
    if (this.kapandi) return;
    clearInterval(this.ping);
    if (!this.sen) return this._ilkHata(kapanis);
    if (this.deneme >= DENEME) return this._hata("Bağlantı koptu ve odaya dönülemedi.");
    this.deneme += 1;
    this._durum("Bağlantı koptu, yeniden bağlanılıyor…", "olumsuz");
    this.tekrar = setTimeout(() => this._baglan(), Math.min(8000, 700 * this.deneme));
  }

  cik() {
    this._gonder({ t: "cik" });
    grupYeriYaz(null);
    this.temizle();
  }

  temizle() {
    this.kapandi = true;
    clearInterval(this.ping);
    clearTimeout(this.tekrar);
    this.zaman?.durdur();
    $("g-secenekler").removeEventListener("click", this._tik);
    $("g-kisiler").removeEventListener("click", this._kisiTik);
    $("g-baslat").removeEventListener("click", this._baslat);
    $("g-kilit").removeEventListener("change", this._kilit);
    document.removeEventListener("keydown", this._tus);
    try { this.ws?.close(1000); } catch {}
  }

  yeniden() {
    if (this.ws?.readyState !== 1) return false;
    this._gonder({ t: "yeniden" });
    return true;
  }

  _lobiyeDon() {
    this.bitti = false;
    this.sorular = [];
    this.kayit = [];
    this.soru = null;
    this.indeks = -1;
    this.sira = null;
    this.cevaplandi = true;
    $("g-lobi").hidden = false;
    $("g-oyun").hidden = true;
    $("g-ilerleme").replaceChildren();
    puanYaz($("g-puan"), 0, true);
    this.lobiFn?.();
  }

  get oyunda() { return !$("g-oyun").hidden; }

  _gonder(v) {
    if (this.ws?.readyState === 1) this.ws.send(JSON.stringify(v));
  }

  _hata(m) {
    if (this.kapandi) return;
    grupYeriYaz(null);
    this.temizle();
    if (this.bitti) this.odaKapandiFn?.(m);
    else this.hataFn?.(m);
  }

  _durum(yazi, sinif = "") {
    $("g-lobi-durum").textContent = yazi;
    $("g-durum").textContent = yazi;
    $("g-durum").className = "c-durum " + sinif;
  }

  _mesaj(m) {
    switch (m.t) {
      case "hosgeldin":
        this.sen = m.sen;
        this.anahtar = m.anahtar;
        this.deneme = 0;
        grupYeriYaz({ kod: this.kod, anahtar: m.anahtar });
        return;
      case "hata": return this._hata(m.m);
      case "uyari": return this._durum(m.m);
      case "oda":
        if (this.bitti) this._lobiyeDon();
        return this._oda(m);
      case "kurucu": return this.kurucuFn?.(m.no === this.sen);
      case "basla": return this._basla(m);
      case "soru": return this._soru(m);
      case "sayac": if (m.i === this.indeks && !this.sonucta) this._sayac(m); return;
      case "sonuc": return this._sonuc(m);
      case "bitti":
        if (this.bitti) return this.kurucuFn?.(m.kurucu === this.sen);
        this.zaman?.durdur();
        this.bitti = true;
        return this.bittiFn?.({ siralama: m.siralama, toplam: m.toplam, sen: this.sen, kurucu: m.kurucu === this.sen, sorular: this.sorular, kayit: this.kayit });
    }
  }

  _yukle(kategoriler) {
    for (const k of kategoriler) kategoriYukle(k).catch(() => {});
  }

  _oda(m) {
    this._yukle(m.ayar.kategoriler);
    const benKurucu = m.kurucu === this.sen;
    const a = m.ayar;
    $("g-ayar").textContent = `${a.kategoriler.length === 5 ? "Karışık" : a.kategoriler.map((k) => KATEGORI_ADLARI[k]).join(", ")} · ${ZORLUK_ADLARI[a.zorluk]} · ${a.sayi} soru · ${a.sure} sn`;
    $("g-sayi").textContent = `${m.oyuncular.length} / ${m.maks} kişi`;
    $("g-kisiler").replaceChildren(...m.oyuncular.map((p) => {
      const li = oge("li", "g-kisi" + (p.no === this.sen ? " sen" : "") + (p.kopuk ? " kopuk" : ""));
      if (p.no === m.kurucu) li.append(ikon("tac"), oge("span", "gorsel-gizli", "Kurucu:"));
      li.append(oge("span", "", `${p.ad}${p.kopuk ? " (bağlantı koptu)" : ""}`));
      if (benKurucu && p.no !== this.sen) {
        const b = oge("button", "g-at");
        b.append(ikon("kapat"));
        b.type = "button";
        b.dataset.no = String(p.no);
        b.dataset.ad = p.ad;
        b.setAttribute("aria-label", `${p.ad} adlı oyuncuyu çıkar`);
        li.append(b);
      }
      return li;
    }));
    const hazir = m.oyuncular.filter((p) => !p.kopuk).length >= 2;
    $("g-kurucu").hidden = !benKurucu;
    $("g-kilit").checked = m.kilit;
    $("g-baslat").disabled = !hazir;
    this._durum(benKurucu
      ? (hazir ? "Herkes geldiyse oyunu başlat." : "Kodu ya da bağlantıyı paylaş. En az 2 kişi gerekli.")
      : "Kurucunun oyunu başlatması bekleniyor.");
  }

  _kisiTik(e) {
    const b = e.target.closest(".g-at");
    if (!b) return;
    const { no, ad } = b.dataset;
    if (confirm(`${ad} odadan çıkarılsın mı? Bu odaya tekrar giremeyebilir.`)) this._gonder({ t: "at", no: Number(no) });
  }

  _basla(m) {
    this._yukle(m.ayar.kategoriler);
    puanYaz($("g-puan"), m.puan, true);
    $("g-kurucu").hidden = true;
    this._durum(m.devam ? "Oyuna döndün. Sıradaki soru geliyor…" : "Hazır ol, oyun başlıyor!");
    if (!m.devam) Ses.joker();
  }

  async _soru(m) {
    this.son = m;
    const gelis = performance.now();
    let s;
    try { s = (await kategoriYukle(ONEK[m.id.slice(0, 2)])).find((x) => x.id === m.id); } catch {}
    if (this.kapandi || this.son !== m) return;
    if (!s) return this._hata("Sorular yüklenemedi. Sayfayı yenileyip tekrar dene.");
    if (this.oyunda && m.i !== this.indeks) soruGecisi([$("g-soru"), $("g-secenekler")]);
    this.soru = s;
    gecmiseEkle([s]);
    if (!this.sorular.includes(s)) this.sorular.push(s);
    this.indeks = m.i;
    this.sira = m.sira;
    this.sonucta = false;
    this.cevaplandi = m.secim !== null;
    $("g-lobi").hidden = true;
    $("g-oyun").hidden = false;
    $("g-sonuc").hidden = true;
    $("g-sira").textContent = `${m.i + 1} / ${m.toplam}`;
    adimCiz($("g-ilerleme"), m.i, m.toplam);
    $("g-soru").textContent = s.soru;
    this._durum(this.cevaplandi ? "Cevabın alındı. Diğerleri bekleniyor…" : "");
    this._sayac(m);
    $("g-secenekler").replaceChildren(...m.sira.map((asil, konum) => {
      const b = oge("button", "secenek" + (asil === m.secim ? " secildi" : ""));
      b.type = "button";
      b.disabled = this.cevaplandi;
      b.dataset.indeks = String(asil);
      b.setAttribute("aria-label", `${HARFLER[konum]} şıkkı: ${s.secenekler[asil]}`);
      const h = oge("span", "harf", HARFLER[konum]);
      h.setAttribute("aria-hidden", "true");
      b.append(h, oge("span", "", s.secenekler[asil]));
      return b;
    }));
    this.zaman?.durdur();
    const ciz = (kalan) => sureYaz($("g-sure"), [$("g-sure-yazi")], kalan, (kalan * 1000) / m.sure);
    const kalan = Math.max(0.1, (m.kalan - (performance.now() - gelis)) / 1000);
    this.zaman = new Zamanlayici(kalan, ciz, () => {});
    zamanlayiciKaydet(this.zaman);
    ciz(kalan);
    this.zaman.baslat();
    window.scrollTo(0, 0);
    $("g-soru").focus({ preventScroll: true });
  }

  _sayac(m) {
    $("g-cevaplayan").textContent = `${m.cevaplayan} / ${m.kisi} cevapladı`;
  }

  _tik(e) {
    const b = e.target.closest(".secenek");
    if (b && !b.disabled) this._cevap(Number(b.dataset.indeks));
  }

  _tus(e) {
    if ($("ekran-grup").hidden || !this.oyunda || e.altKey || e.ctrlKey || e.metaKey || !this.sira) return;
    if (document.querySelector("dialog[open]")) return;
    const tus = e.key.toLocaleLowerCase("tr");
    const k = ["1", "2", "3", "4"].indexOf(tus) !== -1 ? Number(tus) - 1 : ["a", "b", "c", "d"].indexOf(tus);
    if (k < 0) return;
    e.preventDefault();
    this._cevap(this.sira[k]);
  }

  _cevap(secim) {
    if (this.cevaplandi || this.ws?.readyState !== 1) return;
    this.cevaplandi = true;
    this._gonder({ t: "cevap", i: this.indeks, secim });
    for (const b of $("g-secenekler").children) {
      b.disabled = true;
      if (Number(b.dataset.indeks) === secim) b.classList.add("secildi");
    }
    this._durum("Cevabın alındı. Diğerleri bekleniyor…");
    titret(20);
  }

  _sonuc(m) {
    puanYaz($("g-puan"), m.puan);
    if (m.i !== this.indeks || !this.soru) return;
    this.zaman?.durdur();
    this.sonucta = true;
    this.cevaplandi = true;
    const s = this.soru;
    this.kayit.push({ soru: s, dogruMu: m.kazanc > 0 });
    for (const b of $("g-secenekler").children) {
      const i = Number(b.dataset.indeks);
      b.disabled = true;
      b.classList.remove("secildi");
      if (i === m.dogru) b.classList.add("dogru");
      else if (i === m.secim) b.classList.add("yanlis");
    }
    const bas = m.kazanc ? `Doğru! +${m.kazanc}` : `${m.secim === null ? "Süre doldu." : "Yanlış!"} Doğru cevap: ${s.secenekler[m.dogru]}.`;
    this._durum(`${bas}${ayarlar_().aciklama && s.aciklama ? " " + s.aciklama : ""}`, m.kazanc ? "olumlu" : "olumsuz");
    $("g-cevaplayan").textContent = `${m.bilen} / ${m.kisi} kişi bildi`;
    $("g-sonuc-baslik").textContent = `${m.sira}. sıradasın`;
    $("g-ilk").replaceChildren(...siralamaListesi(m.ilk, this.sen));
    $("g-sonuc").hidden = false;
    $("g-sonuc").scrollIntoView({ block: "nearest", behavior: ayarlar_().azHareket ? "auto" : "smooth" });
    if (m.kazanc) { Ses.dogru(); titret(30); } else if (m.secim === null) Ses.sureBitti(); else { Ses.yanlis(); titret([40, 40, 40]); }
  }
}
