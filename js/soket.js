import { SUNUCU, SUNUCU_WS, baglantiYoklat } from "./sunucu.js";

const YER = "kulturo:yedek";
const ACILMA_MS = 10_000;
const YEDEK_ACILMA_MS = 12_000;
const POSTA_MS = 8000;

let yedek = false;
try { yedek = sessionStorage.getItem(YER) === "1"; } catch {}

function yedekYaz(v) {
  yedek = v;
  try { v ? sessionStorage.setItem(YER, "1") : sessionStorage.removeItem(YER); } catch {}
}

export class OyunSoketi extends EventTarget {
  constructor(yol) {
    super();
    this.yol = yol;
    this.readyState = 0;
    this.sira = Promise.resolve();
    this._ayril = () => { if (this.kimlik) this._postala("").catch(() => {}); };
    if (yedek) this._yedekAc(); else this._dogrudanAc();
  }

  _dogrudanAc() {
    let ws, bitti = false;
    const olmadi = async () => {
      if (bitti) return;
      bitti = true;
      clearTimeout(sure);
      try { ws?.close(); } catch {}
      const { sonuc } = await baglantiYoklat(this.yol);
      if (this.readyState !== 0) return;
      if (sonuc === "engel") this._yedekAc(); else this._kapandi(1006);
    };
    const sure = setTimeout(olmadi, ACILMA_MS);
    try { ws = new WebSocket(SUNUCU_WS + this.yol); } catch { olmadi(); return; }
    this.ws = ws;
    ws.addEventListener("open", () => {
      if (bitti || this.readyState !== 0) { try { ws.close(); } catch {} return; }
      clearTimeout(sure);
      this._acildi();
    });
    ws.addEventListener("message", (e) => { if (!bitti) this._mesaj(e.data); });
    ws.addEventListener("close", (e) => {
      if (bitti) return;
      if (this.readyState === 0 && e.code !== 1008) { olmadi(); return; }
      bitti = true;
      clearTimeout(sure);
      this._kapandi(e.code);
    });
  }

  _yedekAc() {
    this.ws = null;
    const es = new EventSource(`${SUNUCU}/akis${this.yol}`);
    this.es = es;
    const sure = setTimeout(() => bitir(1006), YEDEK_ACILMA_MS);
    const bitir = (kod) => {
      clearTimeout(sure);
      es.close();
      if (this.readyState === 0) yedekYaz(false);
      this._kapandi(kod);
    };
    es.addEventListener("kopru", (e) => {
      clearTimeout(sure);
      this.kimlik = e.data;
      if (this.readyState !== 0) { this._postala(""); es.close(); return; }
      addEventListener("pagehide", this._ayril);
      this._acildi();
    });
    es.addEventListener("message", (e) => {
      if (!yedek && !e.data.startsWith('{"t":"hata"')) yedekYaz(true);
      this._mesaj(e.data);
    });
    es.addEventListener("kapandi", (e) => bitir(Number(e.data) || 1006));
    es.addEventListener("error", () => bitir(1006));
  }

  async _postala(metin) {
    const iptal = new AbortController();
    const sure = setTimeout(() => iptal.abort(), POSTA_MS);
    try {
      const r = await fetch(`${SUNUCU}/kopru/${this.kimlik}`, { method: "POST", body: metin, mode: "cors", credentials: "omit", keepalive: true, signal: iptal.signal });
      if (!r.ok) throw new Error(String(r.status));
    } finally {
      clearTimeout(sure);
    }
  }

  send(metin) {
    if (this.readyState !== 1) return;
    if (this.ws) { this.ws.send(metin); return; }
    this.sira = this.sira.then(() => this._postala(metin)).catch(() => {
      this.es?.close();
      this._kapandi(1006);
    });
  }

  close(kod = 1000) {
    if (this.readyState > 1) return;
    this.readyState = 3;
    removeEventListener("pagehide", this._ayril);
    if (this.ws) { try { this.ws.close(kod); } catch {} return; }
    if (!this.kimlik) { this.es?.close(); return; }
    this.sira = this.sira.then(() => this._postala("")).catch(() => {}).then(() => this.es.close());
  }

  _acildi() {
    this.readyState = 1;
    this.dispatchEvent(new Event("open"));
  }

  _mesaj(veri) {
    if (this.readyState === 1) this.dispatchEvent(new MessageEvent("message", { data: veri }));
  }

  _kapandi(kod) {
    if (this.readyState === 3) return;
    this.readyState = 3;
    removeEventListener("pagehide", this._ayril);
    const e = new Event("close");
    e.code = kod;
    this.dispatchEvent(e);
  }
}
