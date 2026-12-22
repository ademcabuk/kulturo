import { DurableObject } from "cloudflare:workers";
import { sayacAl } from "./ortak.js";

export const KOPRU_MS = 45 * 60_000;
const SESSIZ_MS = 45_000;
const MAKS_KUYRUK = 300;
const YAZ = new TextEncoder();

export class Kopru extends DurableObject {
  async fetch(istek) {
    if (this.ws) return new Response(null, { status: 409 });
    const yol = new URL(istek.url).pathname;
    const [, tur, kod] = yol.split("/");
    const ad = tur === "grup" ? this.env.GRUP : this.env.ODA;
    const kimlik = this.ctx.id.toString();
    this.acik = true;
    const akis = new ReadableStream({
      start: (c) => { this.akis = c; },
      cancel: () => this._bitir(1000),
    }, { highWaterMark: MAKS_KUYRUK });
    try {
      const yanit = await ad.get(ad.idFromName(kod)).fetch("https://oda" + yol, { headers: { Upgrade: "websocket", "X-Ip-Ozet": istek.headers.get("X-Ip-Ozet") || "" } });
      const ws = yanit.webSocket;
      if (!ws) throw new Error("soket yok");
      this.ws = ws;
      this._yaz(`event: kopru\ndata: ${kimlik}\n\n`);
      ws.addEventListener("message", (e) => this._yaz(`data: ${e.data}\n\n`));
      ws.addEventListener("close", (e) => this._bitir(e.code));
      ws.addEventListener("error", () => this._bitir(1011));
      ws.accept();
    } catch (e) {
      await this._bitir(1011);
      throw e;
    }
    this.son = Date.now();
    this.bas = this.son;
    this.nabiz = setInterval(() => {
      const simdi = Date.now();
      if (simdi - this.son > SESSIZ_MS || simdi - this.bas > KOPRU_MS) this._bitir(1000);
      else this._yaz(": \n\n");
    }, 10_000);
    return new Response(akis, { headers: { "Content-Type": "text/event-stream; charset=utf-8", "Cache-Control": "no-store, no-transform" } });
  }

  async gonder(metin) {
    if (!this.acik || !this.ws) return false;
    this.son = Date.now();
    if (!metin) { await this._bitir(1000); return true; }
    try { this.ws.send(metin); } catch { await this._bitir(1011); return false; }
    return true;
  }

  _yaz(metin) {
    if (!this.acik) return;
    try {
      if (this.akis.desiredSize <= 0) return void this._bitir(1011);
      this.akis.enqueue(YAZ.encode(metin));
    } catch { this._bitir(1011); }
  }

  async _bitir(kod) {
    if (!this.acik) return;
    this.acik = false;
    clearInterval(this.nabiz);
    try { this.akis.enqueue(YAZ.encode(`event: kapandi\ndata: ${Number(kod) || 1006}\n\n`)); } catch {}
    try { this.akis.close(); } catch {}
    try { this.ws?.close(1000, "kopru"); } catch {}
    await sayacAl(this.env).kopruBirak(this.ctx.id.toString()).catch(() => {});
  }
}
