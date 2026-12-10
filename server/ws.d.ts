// Just enough of the ws package's types for the phone server (ws ships no types of its own).
declare module 'ws' {
  import type { IncomingMessage } from 'node:http';
  import type { Duplex } from 'node:stream';
  export class WebSocket {
    static OPEN: number;
    readyState: number;
    constructor(url: string);
    send(data: string): void;
    close(): void;
    on(event: 'message', cb: (data: Buffer) => void): this;
    on(event: 'close', cb: () => void): this;
    on(event: 'open', cb: () => void): this;
    on(event: 'error', cb: (e: Error) => void): this;
  }
  export class WebSocketServer {
    constructor(opts: { noServer: true });
    handleUpgrade(req: IncomingMessage, socket: Duplex, head: Buffer, cb: (ws: WebSocket) => void): void;
  }
}
