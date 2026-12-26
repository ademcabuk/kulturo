import { kategoriYukle, Zamanlayici, zamanlayiciKaydet } from "./game.js";
import { Ses, titret, ayarlar_ } from "./settings.js";
import { gecmiseEkle, gecmisPaketi } from "./storage.js";
import { SUNUCU, BAGLANTI_MESAJ, baglantiYoklat, olay } from "./sunucu.js";
import { OyunSoketi } from "./soket.js";
import { adimCiz, sureYaz } from "./ikon.js";
import { puanYaz, soruGecisi } from "./hareket.js";

const HARFLER = ["A", "B", "C", "D"];
const ONEK = { tr: "turkiye", dn: "dunya", hd: "hayvanlar-doga", ib: "insan-bilim", dg: "deniz-gokyuzu" };
const $ = (id) => document.getElementById(id);

export async function odaKoduAl(grup = false) {
  const r = await fetch(SUNUCU + "/kod" + (grup ? "?tur=grup" : ""), { method: "POST", mode: "cors", credentials: "omit" });
  if (!r.ok) throw new Error("kod");
  return (await r.json()).kod;
}

async function hamSorular(idler) {
  const kats = [...new Set(idler.map((id) => ONEK[id.slice(0, 2)]).filter(Boolean))];
  const listeler = await Promise.all(kats.map((k) => kategoriYukle(k)));
  const harita = new Map(listeler.flat().map((s) => [s.id, s]));
  const sonuc = idler.map((id) => harita.get(id));
  if (sonuc.some((s) => !s)) throw new Error("eksik");
  return sonuc;
}

export class Cevrimici {
  constructor({ rol, kod, ad, sorular, ayar, bitti, hata }) {
    this.rol = rol;
    this.kod = kod;
    this.ad = ad;
    this.hostSorular = sorular;
    this.ayar = ayar;
    this.bittiFn = bitti;
    this.hataFn = hata;
    this.sorular = [];
    this.adlar = ["", ""];
    this.puan = [0, 0];
    this.dogru = [0, 0];
    this.kayit = [];
    this.indeks = -1;
    this.sira = null;
    this.cevaplandi = false;
    this.kapandi = false;
    this.zaman = null;
    this.ilkDeneme = 0;
    this._tus = this._tus.bind(this);
    this._tik = this._tik.bind(this);
  }

  async baslat() {
    this._lobi(this.rol === "kur" ? "Oda kuruluyor…" : "Odaya bağlanılıyor…");
    $("c-kod").textContent = this.kod;
    $("c-ilerleme").replaceChildren();
    $("c-paylas").hidden = this.rol !== "kur";
    $("c-secenekler").addEventListener("click", this._tik);
    if (this.rol === "kur") {
      try { this.hostSorular = await hamSorular(this.hostSorular.map((s) => s.id)); }
      catch { return this._hata("Sorular hazırlanamadı."); }
    }
    document.addEventListener("keydown", this._tus);
    this._baglan();
  }

  _baglan() {
    if (this.kapandi) return;
    this.acildi = false;
    this.mesajGeldi = false;
    const ws = new OyunSoketi(`/oda/${this.kod}`);
    this.ws = ws;
    ws.addEventListener("open", () => {
      if (this.ws !== ws) return;
      this.acildi = true;
      if (this.rol === "kur") this._gonder({ t: "kur", ad: this.ad, ayar: this.ayar, sorular: this.hostSorular.map((s) => s.id), gor: gecmisPaketi() });
      else this._gonder({ t: "katil", ad: this.ad, gor: gecmisPaketi() });
      this.ping = setInterval(() => this._gonder({ t: "ping" }), 25_000);
    });
    ws.addEventListener("message", (e) => {
      if (this.ws !== ws) return;
      let m;
      try { m = JSON.parse(e.data); } catch { return; }
      this.mesajGeldi = true;
      this._mesaj(m);
    });
    ws.addEventListener("close", (e) => {
      if (this.ws !== ws || this.kapandi || this.bitti) return;
      clearInterval(this.ping);
      if (!this.acildi || (e.code === 1008 && !this.mesajGeldi)) return this._ilkHata(e.code);
      this._hata("Bağlantı koptu.");
    });
  }

  async _ilkHata(kapanis) {
    if (this.kapandi) return;
    if (kapanis === 1008) return this._hata("Bu oda dolu.");
    this._lobi("Bağlantı kontrol ediliyor…");
    const { durum, sonuc } = await baglantiYoklat(`/oda/${this.kod}`);
    if (this.kapandi) return;
    if ((sonuc === "engel" || sonuc === "internet") && this.ilkDeneme < 2) {
      this.ilkDeneme += 1;
      this._lobi("Bağlanılamadı, yeniden deneniyor…");
      this.tekrar = setTimeout(() => this._baglan(), 800 * this.ilkDeneme);
      return;
    }
    if (sonuc !== "yok") olay({ t: "baglanti", tur: "oda", acildi: false, kapanis, durum, deneme: this.ilkDeneme });
    this._hata(BAGLANTI_MESAJ[sonuc]);
  }

  temizle() {
    this.kapandi = true;
    clearInterval(this.ping);
    clearTimeout(this.tekrar);
    this.zaman?.durdur();
    $("c-secenekler").removeEventListener("click", this._tik);
    document.removeEventListener("keydown", this._tus);
    try { this.ws?.close(1000); } catch {}
  }

  _gonder(v) {
    if (this.ws?.readyState === 1) this.ws.send(JSON.stringify(v));
  }

  _hata(m) {
    if (this.kapandi) return;
    this.temizle();
    this.hataFn?.(m);
  }

  _lobi(yazi) {
    $("c-lobi").hidden = false;
    $("c-oyun").hidden = true;
    $("c-lobi-durum").textContent = yazi;
  }

  async _mesaj(m) {
    if (m.t === "hata") return this._hata(m.m);
    if (m.t === "bekle") return this._lobi("Rakip bekleniyor. Kodu ya da bağlantıyı arkadaşına gönder.");
    if (m.t === "basla") return this._basla(m);
    if (m.t === "soru") return this._soru(m);
    if (m.t === "rakip-cevapladi") { $("c-rakip").textContent = `${this.adlar[1]} cevapladı`; return; }
    if (m.t === "sonuc") return this._sonuc(m);
    if (m.t === "bitti") {
      this.bitti = true;
      this.temizle();
      return this.bittiFn?.({ adlar: this.adlar, puan: m.puan, dogru: m.dogru, toplam: m.toplam, sorular: this.sorular, kayit: this.kayit });
    }
    if (m.t === "rakip-ayrildi") {
      this.bitti = true;
      this.temizle();
      return this.bittiFn?.({ adlar: this.adlar, puan: this.puan, dogru: this.dogru, toplam: this.sorular.length, sorular: this.sorular, kayit: this.kayit, ayrildi: true });
    }
  }

  async _basla(m) {
    this.adlar = [m.adlar[m.sen], m.adlar[1 - m.sen]];
    $("c-ad-sen").textContent = this.adlar[0];
    $("c-ad-rakip").textContent = this.adlar[1];
    puanYaz($("c-puan-sen"), 0, true);
    puanYaz($("c-puan-rakip"), 0, true);
    this.sureSn = m.ayar?.sure || 20;
    this._lobi(`${this.adlar[1]} geldi! Sorular hazırlanıyor…`);
    try {
      this.sorular = await hamSorular(m.sorular);
      if (this.bekleyen) this._soru(this.bekleyen);
    } catch {
      this._hata("Sorular yüklenemedi. Sayfayı yenileyip tekrar dene.");
    }
  }

  _soru(m) {
    const s = this.sorular[m.i];
    if (!s) { this.bekleyen = m; return; }
    this.bekleyen = null;
    gecmiseEkle([s]);
    if (m.i > 0 && !$("c-oyun").hidden) soruGecisi([$("c-soru"), $("c-secenekler")]);
    this.indeks = m.i;
    this.sira = m.sira;
    this.cevaplandi = false;
    $("c-lobi").hidden = true;
    $("c-oyun").hidden = false;
    $("c-sira").textContent = `${m.i + 1} / ${this.sorular.length}`;
    adimCiz($("c-ilerleme"), m.i, this.sorular.length);
    $("c-soru").textContent = s.soru;
    $("c-durum").textContent = "";
    $("c-durum").className = "c-durum";
    $("c-rakip").textContent = `${this.adlar[1]} düşünüyor…`;
    $("c-secenekler").replaceChildren(...m.sira.map((asil, konum) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "secenek";
      b.dataset.indeks = String(asil);
      const h = document.createElement("span");
      h.className = "harf";
      h.setAttribute("aria-hidden", "true");
      h.textContent = HARFLER[konum];
      const t = document.createElement("span");
      t.textContent = s.secenekler[asil];
      b.setAttribute("aria-label", `${HARFLER[konum]} şıkkı: ${s.secenekler[asil]}`);
      b.append(h, t);
      return b;
    }));
    this.zaman?.durdur();
    const ciz = (kalan, oran) => sureYaz($("c-sure"), [$("c-sure-yazi")], kalan, oran);
    this.zaman = new Zamanlayici(m.sure / 1000, ciz, () => {});
    zamanlayiciKaydet(this.zaman);
    ciz(m.sure / 1000, 1);
    this.zaman.baslat();
    $("c-soru").focus({ preventScroll: true });
  }

  _tik(e) {
    const b = e.target.closest(".secenek");
    if (b && !b.disabled) this._cevap(Number(b.dataset.indeks));
  }

  _tus(e) {
    if ($("ekran-cevrimici").hidden || e.altKey || e.ctrlKey || e.metaKey || !this.sira) return;
    if (document.querySelector("dialog[open]")) return;
    const tus = e.key.toLocaleLowerCase("tr");
    const k = ["1", "2", "3", "4"].indexOf(tus) !== -1 ? Number(tus) - 1 : ["a", "b", "c", "d"].indexOf(tus);
    if (k < 0) return;
    e.preventDefault();
    this._cevap(this.sira[k]);
  }

  _cevap(secim) {
    if (this.cevaplandi || this.indeks < 0) return;
    this.cevaplandi = true;
    this._gonder({ t: "cevap", i: this.indeks, secim });
    [...$("c-secenekler").children].forEach((b) => {
      b.disabled = true;
      if (Number(b.dataset.indeks) === secim) b.classList.add("secildi");
    });
    $("c-durum").textContent = "Cevabın alındı. Rakip bekleniyor…";
    titret(20);
  }

  _sonuc(m) {
    this.zaman?.durdur();
    const s = this.sorular[m.i];
    [...$("c-secenekler").children].forEach((b) => {
      const i = Number(b.dataset.indeks);
      b.disabled = true;
      b.classList.remove("secildi");
      if (i === m.dogru) b.classList.add("dogru");
      else if (i === m.secim) b.classList.add("yanlis");
    });
    this.puan = m.puan;
    this.kayit.push({ soru: s, dogruMu: m.kazanc > 0 });
    if (m.kazanc) this.dogru[0] += 1;
    if (m.rakipKazanc) this.dogru[1] += 1;
    puanYaz($("c-puan-sen"), m.puan[0]);
    puanYaz($("c-puan-rakip"), m.puan[1]);
    const rakip = this.adlar[1];
    const rakipYazi = m.rakipKazanc ? `${rakip} de bildi (+${m.rakipKazanc}).` : m.rakipSecim === null ? `${rakip} cevap vermedi.` : `${rakip} yanıldı.`;
    let yazi;
    if (m.kazanc) yazi = m.ilk ? `Doğru ve ilk sen! +${m.kazanc}` : `Doğru! +${m.kazanc}`;
    else yazi = m.secim === null ? "Süre doldu." : "Yanlış!";
    const acik = !m.kazanc ? ` Doğru cevap: ${s.secenekler[m.dogru]}.` : "";
    const el = $("c-durum");
    el.textContent = `${yazi}${acik} ${rakipYazi}${ayarlar_().aciklama && s.aciklama ? " " + s.aciklama : ""}`;
    el.className = "c-durum " + (m.kazanc ? "olumlu" : "olumsuz");
    $("c-rakip").textContent = "";
    if (m.kazanc) { Ses.dogru(); titret(30); } else if (m.secim === null) Ses.sureBitti(); else { Ses.yanlis(); titret([40, 40, 40]); }
  }
}
