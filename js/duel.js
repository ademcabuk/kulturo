import { Zamanlayici, zamanlayiciKaydet, TABAN_PUAN } from "./game.js";
import { Ses, titret, ayarlar_ } from "./settings.js";

const HARFLER = ["A", "B", "C", "D"];
const TUSLAR = [
  ["1", "2", "3", "4"],
  ["7", "8", "9", "0"],
];
const BEKLEME_MS = 2600;

export class Duello {
  constructor({ sorular, adlar, sure, bitti }) {
    this.sorular = sorular;
    this.adlar = adlar;
    this.sure = sure || 20;
    this.bittiFn = bitti;
    this.indeks = 0;
    this.puan = [0, 0];
    this.dogru = [0, 0];
    this.kilit = [false, false];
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
    this.siraEl = document.getElementById("d-sira");

    this._pointer = this._pointer.bind(this);
    this._tus = this._tus.bind(this);
    this._yonelim = this._yonelim.bind(this);
  }

  baslat() {
    this.el.forEach((e, o) => { e.ad.textContent = this.adlar[o]; e.puan.textContent = "0"; });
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

  _yonelim() {
    this.ekran.classList.toggle("cevir", ayarlar_().duelloCevir);
  }

  _soruGoster() {
    const s = this.sorular[this.indeks];
    this.kilit = [false, false];
    this.cozuldu = false;
    this.siraEl.textContent = `${this.indeks + 1}/${this.sorular.length}`;
    this.yarilar.forEach((y) => y.classList.remove("kilitli", "kazandi", "kaybetti"));

    this.el.forEach((e, o) => {
      e.soru.textContent = s.soru;
      e.durum.textContent = "";
      e.sec.replaceChildren(...s.secenekler.map((metin, i) => {
        const b = document.createElement("button");
        b.type = "button";
        b.className = "secenek";
        b.dataset.oyuncu = String(o);
        b.dataset.indeks = String(i);
        b.setAttribute("aria-label", `${this.adlar[o]}: ${HARFLER[i]} şıkkı, ${metin}`);
        const h = document.createElement("span");
        h.className = "harf";
        h.textContent = HARFLER[i];
        const m = document.createElement("span");
        m.textContent = metin;
        b.append(h, m);
        return b;
      }));
    });

    this.zamanlayici?.durdur();
    this.zamanlayici = new Zamanlayici(
      this.sure,
      (kalan, oran) => {
        this.sureEl.style.transform = `scaleX(${oran})`;
        this.sureEl.classList.toggle("az", kalan <= 5);
      },
      () => this._coz(-1),
    );
    zamanlayiciKaydet(this.zamanlayici);
    this.sureEl.style.transform = "scaleX(1)";
    this.sureEl.classList.remove("az");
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
        this.cevap(o, i);
        return;
      }
    }
  }

  cevap(oyuncu, secim) {
    if (this.cozuldu || this.kilit[oyuncu]) return;
    const s = this.sorular[this.indeks];
    const btn = this.el[oyuncu].sec.children[secim];
    if (secim === s.dogru) {
      const kazanc = TABAN_PUAN[s.zorluk];
      this.puan[oyuncu] += kazanc;
      this.dogru[oyuncu] += 1;
      this.el[oyuncu].puan.textContent = String(this.puan[oyuncu]);
      btn.classList.add("dogru");
      this.yarilar[oyuncu].classList.add("kazandi");
      this.el[oyuncu].durum.textContent = `Doğru! +${kazanc}`;
      Ses.dogru();
      titret(30);
      this._coz(oyuncu);
    } else {
      this.kilit[oyuncu] = true;
      btn.classList.add("yanlis");
      this.yarilar[oyuncu].classList.add("kilitli", "kaybetti");
      this.el[oyuncu].durum.textContent = "Yanlış! Bu soruda kilitlendin.";
      Ses.yanlis();
      titret([40, 40, 40]);
      if (this.kilit[0] && this.kilit[1]) this._coz(-2);
    }
  }

  _coz(kazanan) {
    if (this.cozuldu) return;
    this.cozuldu = true;
    this.zamanlayici?.durdur();
    const s = this.sorular[this.indeks];
    if (kazanan === -1) Ses.sureBitti();

    this.el.forEach((e, o) => {
      [...e.sec.children].forEach((b, i) => {
        b.disabled = true;
        if (i === s.dogru) b.classList.add("dogru");
      });
      if (o !== kazanan) {
        const ac = ayarlar_().aciklama && s.aciklama ? s.aciklama : `Doğru cevap: ${s.secenekler[s.dogru]}`;
        if (kazanan >= 0) e.durum.textContent = `${this.adlar[kazanan]} bildi. ${ac}`;
        else if (kazanan === -1) e.durum.textContent = `Süre doldu. ${ac}`;
        else e.durum.textContent = `İkiniz de yanıldınız. ${ac}`;
      }
    });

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
      toplam: this.sorular.length,
      sorular: this.sorular,
    });
  }
}
