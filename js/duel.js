import { Zamanlayici, zamanlayiciKaydet, TABAN_PUAN } from "./game.js";
import { Ses, titret, ayarlar_ } from "./settings.js";
import { gecmiseEkle } from "./storage.js";
import { sureYaz } from "./ikon.js";
import { puanYaz, soruGecisi } from "./hareket.js";

const HARFLER = ["A", "B", "C", "D"];
const TUSLAR = [
  ["1", "2", "3", "4"],
  ["7", "8", "9", "0"],
];
const BEKLEME_MS = 2600;
const ILK_BONUS = 0.5;

function karisikSira(n) {
  const a = [...Array(n).keys()];
  for (let i = n - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export class Duello {
  constructor({ sorular, adlar, sure, bitti }) {
    this.sorular = sorular;
    this.adlar = adlar;
    this.sure = sure || 20;
    this.bittiFn = bitti;
    this.indeks = 0;
    this.puan = [0, 0];
    this.dogru = [0, 0];
    this.bos = 0;
    this.kayit = [[], []];
    this.secim = [null, null];
    this.sira = [];
    this.cozuldu = false;
    this.zamanlayici = null;
    this.beklemeId = 0;

    this.ekran = document.getElementById("ekran-duello");
    this.yarilar = [document.getElementById("yari-1"), document.getElementById("yari-2")];
    this.el = [0, 1].map((o) => ({
      ad: document.getElementById(`d-ad-${o + 1}`),
      puan: document.getElementById(`d-puan-${o + 1}`),
      soru: document.getElementById(`d-soru-${o + 1}`),
      sec: document.getElementById(`d-sec-${o + 1}`),
      durum: document.getElementById(`d-durum-${o + 1}`),
    }));
    this.sureEl = document.getElementById("d-sure");
    this.sureYazilar = [1, 2].map((n) => document.getElementById(`d-sure-yazi-${n}`));
    this.siraEl = document.getElementById("d-sira");

    this._pointer = this._pointer.bind(this);
    this._tus = this._tus.bind(this);
    this._yonelim = this._yonelim.bind(this);
  }

  baslat() {
    this.el.forEach((e, o) => { e.ad.textContent = this.adlar[o]; puanYaz(e.puan, 0, true); });
    this._yonelim();
    this.ekran.addEventListener("pointerdown", this._pointer);
    document.addEventListener("keydown", this._tus);
    window.addEventListener("resize", this._yonelim);
    this._soruGoster();
  }

  temizle() {
    this.zamanlayici?.durdur();
    clearTimeout(this.beklemeId);
    this.ekran.removeEventListener("pointerdown", this._pointer);
    document.removeEventListener("keydown", this._tus);
    window.removeEventListener("resize", this._yonelim);
  }

  devam() {
    if (this.zamanlayici) this.zamanlayici.son = performance.now();
  }

  _yonelim() {
    this.ekran.classList.toggle("cevir", ayarlar_().duelloCevir);
  }

  _soruGoster() {
    const s = this.sorular[this.indeks];
    gecmiseEkle([s]);
    if (this.indeks > 0) for (const e of this.el) soruGecisi([e.soru, e.sec]);
    this.secim = [null, null];
    this.sira = [];
    this.cozuldu = false;
    this.siraEl.textContent = `${this.indeks + 1}/${this.sorular.length}`;
    this.yarilar.forEach((y) => y.classList.remove("kilitli", "kazandi", "kaybetti"));

    const sira0 = karisikSira(s.secenekler.length);
    let sira1 = karisikSira(s.secenekler.length);
    while (sira1.indexOf(s.dogru) === sira0.indexOf(s.dogru)) sira1 = karisikSira(s.secenekler.length);
    this.el.forEach((e, o) => {
      e.soru.textContent = s.soru;
      e.durum.textContent = "";
      e.sec.replaceChildren(...(o === 0 ? sira0 : sira1).map((i, konum) => {
        const metin = s.secenekler[i];
        const b = document.createElement("button");
        b.type = "button";
        b.className = "secenek";
        b.dataset.oyuncu = String(o);
        b.dataset.indeks = String(i);
        b.setAttribute("aria-label", `${this.adlar[o]}: ${HARFLER[konum]} şıkkı, ${metin}`);
        const h = document.createElement("span");
        h.className = "harf";
        h.textContent = HARFLER[konum];
        const m = document.createElement("span");
        m.textContent = metin;
        b.append(h, m);
        return b;
      }));
    });

    this.zamanlayici?.durdur();
    this.zamanlayici = new Zamanlayici(
      this.sure,
      (kalan, oran) => sureYaz(this.sureEl, this.sureYazilar, kalan, oran),
      () => this._coz(true),
    );
    zamanlayiciKaydet(this.zamanlayici);
    sureYaz(this.sureEl, this.sureYazilar, this.sure, 1);
    this.zamanlayici.baslat();
  }

  _pointer(e) {
    const b = e.target.closest?.(".secenek");
    if (!b || !this.ekran.contains(b)) return;
    if (e.pointerType === "mouse" && e.button !== 0) return;
    e.preventDefault();
    this.cevap(Number(b.dataset.oyuncu), Number(b.dataset.indeks));
  }

  _tus(e) {
    if (e.repeat || e.altKey || e.ctrlKey || e.metaKey) return;
    if (e.key === "Escape") return;
    for (let o = 0; o < 2; o++) {
      const i = TUSLAR[o].indexOf(e.key);
      if (i !== -1) {
        e.preventDefault();
        const b = this.el[o].sec.children[i];
        if (b) this.cevap(o, Number(b.dataset.indeks));
        return;
      }
    }
  }

  cevap(oyuncu, secim) {
    if (this.cozuldu || this.secim[oyuncu] !== null) return;
    this.secim[oyuncu] = secim;
    this.sira.push(oyuncu);
    const e = this.el[oyuncu];
    [...e.sec.children].forEach((b) => { b.disabled = true; if (Number(b.dataset.indeks) === secim) b.classList.add("secildi"); });
    this.yarilar[oyuncu].classList.add("kilitli");
    e.durum.textContent = this.sira.length === 1 ? "Cevabın alındı, rakip bekleniyor." : "Cevabın alındı.";
    titret(20);
    if (this.secim[0] !== null && this.secim[1] !== null) this._coz(false);
  }

  _coz(sureDoldu) {
    if (this.cozuldu) return;
    this.cozuldu = true;
    this.zamanlayici?.durdur();
    const s = this.sorular[this.indeks];
    const taban = TABAN_PUAN[s.zorluk];
    const ilk = this.sira.find((o) => this.secim[o] === s.dogru);
    const ac = ayarlar_().aciklama && s.aciklama ? ` ${s.aciklama}` : ` Doğru cevap: ${s.secenekler[s.dogru]}.`;
    let biriBildi = false;

    this.el.forEach((e, o) => {
      const secilen = this.secim[o];
      const dogruMu = secilen === s.dogru;
      this.kayit[o].push({ soru: s, dogruMu });
      [...e.sec.children].forEach((b) => {
        const i = Number(b.dataset.indeks);
        b.disabled = true;
        b.classList.remove("secildi");
        if (i === s.dogru) b.classList.add("dogru");
        else if (i === secilen) b.classList.add("yanlis");
      });
      if (dogruMu) {
        biriBildi = true;
        const kazanc = o === ilk ? taban + Math.round(taban * ILK_BONUS) : taban;
        this.puan[o] += kazanc;
        this.dogru[o] += 1;
        puanYaz(e.puan, this.puan[o]);
        this.yarilar[o].classList.add("kazandi");
        e.durum.textContent = o === ilk ? `Doğru ve ilk sen! +${kazanc}` : `Doğru! +${kazanc}`;
      } else {
        this.yarilar[o].classList.add("kaybetti");
        e.durum.textContent = (secilen === null ? (sureDoldu ? "Süre doldu." : "Cevap vermedin.") : "Yanlış!") + ac;
      }
    });

    if (!biriBildi) this.bos += 1;
    if (biriBildi) { Ses.dogru(); titret(30); }
    else if (sureDoldu) Ses.sureBitti();
    else { Ses.yanlis(); titret([40, 40, 40]); }

    this.beklemeId = setTimeout(() => {
      this.indeks += 1;
      if (this.indeks >= this.sorular.length) this._bitir();
      else this._soruGoster();
    }, BEKLEME_MS + (ayarlar_().aciklama ? 900 : 0));
  }

  _bitir() {
    this.temizle();
    Ses.bitis();
    this.bittiFn?.({
      adlar: this.adlar,
      puan: this.puan.slice(),
      dogru: this.dogru.slice(),
      bos: this.bos,
      kayit: this.kayit,
      toplam: this.sorular.length,
      sorular: this.sorular,
    });
  }
}
