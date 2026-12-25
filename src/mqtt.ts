/** Client MQTT 3.1.1 ridotto all'osso (QoS 0) su WebSocket: funziona anche in Expo Go. */
const enc = new TextEncoder();
const dec = new TextDecoder();

const str = (s: string) => {
  const b = enc.encode(s);
  return [b.length >> 8, b.length & 255, ...b];
};
const packet = (head: number, body: number[]) => {
  const size: number[] = [];
  let n = body.length;
  do {
    const d = n % 128;
    n = Math.floor(n / 128);
    size.push(n ? d | 128 : d);
  } while (n);
  return new Uint8Array([head, ...size, ...body]);
};

export type Link = { publish: (topic: string, data: Uint8Array, retain?: boolean) => void; wake: () => void; alive: () => boolean; close: () => void };

export function connect(url: string, topics: string[], onMessage: (topic: string, data: Uint8Array) => void, onOpen: () => void): Link {
  let ws: WebSocket | null = null;
  let ready = false;
  let closed = false;
  let heard = 0;
  let started = 0;
  let retry: ReturnType<typeof setTimeout> | undefined;
  let buf = new Uint8Array(0);

  const send = (p: Uint8Array) => {
    if (ws?.readyState === 1) ws.send(p as unknown as ArrayBuffer);
  };
  const drop = () => {
    ready = false;
    const old = ws;
    ws = null;
    try {
      old?.close();
    } catch {}
    clearTimeout(retry);
    if (!closed) retry = setTimeout(open, 2000);
  };
  const read = (chunk: Uint8Array) => {
    const all = new Uint8Array(buf.length + chunk.length);
    all.set(buf);
    all.set(chunk, buf.length);
    buf = all;
    while (buf.length >= 2) {
      let len = 0;
      let mul = 1;
      let i = 1;
      let more = true;
      while (more) {
        if (i >= buf.length) return;
        if (i > 4) return drop();
        len += (buf[i] & 127) * mul;
        mul *= 128;
        more = (buf[i++] & 128) !== 0;
      }
      if (buf.length < i + len) return;
      const type = buf[0] >> 4;
      const body = buf.slice(i, i + len);
      buf = buf.slice(i + len);
      if (type === 2) {
        if (body[1] !== 0) return drop();
        send(packet(0x82, [0, 1, ...topics.flatMap((t) => [...str(t), 0])]));
      } else if (type === 9) {
        ready = true;
        onOpen();
      } else if (type === 3) {
        const at = 2 + (body[0] << 8) + body[1];
        onMessage(dec.decode(body.slice(2, at)), body.slice(at));
      }
    }
  };
  function open() {
    if (closed) return;
    buf = new Uint8Array(0);
    started = Date.now();
    const sock = new WebSocket(url, "mqtt");
    ws = sock;
    sock.binaryType = "arraybuffer";
    sock.onopen = () => {
      if (sock !== ws) return;
      heard = Date.now();
      const id = "pg" + Math.random().toString(36).slice(2, 14);
      send(packet(0x10, [...str("MQTT"), 4, 2, 0, 30, ...str(id)]));
    };
    sock.onmessage = (e) => {
      if (sock !== ws) return;
      heard = Date.now();
      read(new Uint8Array(e.data as ArrayBuffer));
    };
    sock.onclose = () => sock === ws && drop();
    sock.onerror = () => sock === ws && drop();
  }
  const pulse = setInterval(() => {
    const t = Date.now();
    if (ready && t - heard > 25000) drop();
    else if (!ready && ws && t - started > 12000) drop();
    else if (ready) send(new Uint8Array([0xc0, 0]));
  }, 9000);
  open();

  return {
    publish(to, data, retain) {
      if (ready) send(packet(retain ? 0x31 : 0x30, [...str(to), ...data]));
    },
    alive: () => ready && Date.now() - heard < 20000,
    // Al ritorno in primo piano il collegamento può essere morto senza avvisare: si riparte pulito.
    wake() {
      if (closed) return;
      if (Date.now() - heard > 12000) {
        drop();
        clearTimeout(retry);
        open();
      }
    },
    close() {
      closed = true;
      clearInterval(pulse);
      clearTimeout(retry);
      setTimeout(() => ws?.close(), 500);
    },
  };
}
