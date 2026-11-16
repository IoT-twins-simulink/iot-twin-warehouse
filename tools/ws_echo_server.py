#!/usr/bin/env python3
"""零依赖 WebSocket 测试服务器 —— 用于验证「接收数据 → 打印」链路。

    python tools/ws_echo_server.py 9001

然后在应用的数据接入面板连接 ws://127.0.0.1:9001：
  * 服务器每 1 秒推送一条仓库遥测 JSON（前端会联动更新右侧环境读数）
  * 在面板里发送任何文本，服务器会回显并打印到本终端
仅用 Python 标准库实现，不需要 pip install websockets。
"""
import base64
import hashlib
import json
import random
import socket
import struct
import sys
import threading
import time
from datetime import datetime

GUID = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11"


def read_exact(conn, n):
    buf = b""
    while len(buf) < n:
        chunk = conn.recv(n - len(buf))
        if not chunk:
            raise ConnectionError("closed")
        buf += chunk
    return buf


def handshake(conn):
    req = b""
    while b"\r\n\r\n" not in req:
        chunk = conn.recv(4096)
        if not chunk:
            raise ConnectionError("closed")
        req += chunk
    key = None
    for line in req.split(b"\r\n")[1:]:
        if line.lower().startswith(b"sec-websocket-key:"):
            key = line.split(b":", 1)[1].strip().decode()
    if not key:
        raise ValueError("missing Sec-WebSocket-Key")
    accept = base64.b64encode(hashlib.sha1((key + GUID).encode()).digest()).decode()
    conn.sendall(
        (
            "HTTP/1.1 101 Switching Protocols\r\n"
            "Upgrade: websocket\r\n"
            "Connection: Upgrade\r\n"
            "Sec-WebSocket-Accept: %s\r\n\r\n" % accept
        ).encode()
    )


def send_text(conn, text, lock):
    payload = text.encode("utf-8")
    n = len(payload)
    head = bytearray([0x81])
    if n < 126:
        head.append(n)
    elif n < 65536:
        head.append(126)
        head.extend(struct.pack(">H", n))
    else:
        head.append(127)
        head.extend(struct.pack(">Q", n))
    with lock:
        conn.sendall(bytes(head) + payload)


def recv_text(conn):
    b1, b2 = read_exact(conn, 2)
    opcode = b1 & 0x0F
    n = b2 & 0x7F
    masked = bool(b2 & 0x80)
    if n == 126:
        n = struct.unpack(">H", read_exact(conn, 2))[0]
    elif n == 127:
        n = struct.unpack(">Q", read_exact(conn, 8))[0]
    mask = read_exact(conn, 4) if masked else None
    payload = read_exact(conn, n)
    if mask:
        payload = bytes(c ^ mask[i % 4] for i, c in enumerate(payload))
    if opcode == 0x8:
        raise ConnectionError("close frame")
    return payload.decode("utf-8", "replace")


def handle(conn, addr, lock):
    alive = {"on": True}
    try:
        handshake(conn)
        print("[+] client connected %s:%s" % addr)
        conn.settimeout(1.0)

        def push_loop():
            seq = 0
            while alive["on"]:
                seq += 1
                msg = {
                    "device": "TEMP-A01",
                    "zone": "A",
                    "temp": round(21.8 + random.random() * 1.6, 1),
                    "humidity": 52 + random.randint(0, 6),
                    "pm25": 24 + random.randint(0, 12),
                    "seq": seq,
                    "ts": datetime.now().isoformat(timespec="seconds"),
                }
                try:
                    send_text(conn, json.dumps(msg, ensure_ascii=False), lock)
                except Exception:
                    break
                time.sleep(1.0)

        threading.Thread(target=push_loop, daemon=True).start()

        while alive["on"]:
            try:
                text = recv_text(conn)
            except socket.timeout:
                continue
            print("[RX] %s" % text)
            send_text(
                conn,
                json.dumps({"echo": text, "ts": datetime.now().isoformat(timespec="seconds")}),
                lock,
            )
    except Exception as exc:
        print("[-] client %s:%s : %s" % (addr[0], addr[1], exc))
    finally:
        alive["on"] = False
        conn.close()
        print("[-] client disconnected %s:%s" % addr)


def main():
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 9001
    srv = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    srv.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
    srv.bind(("127.0.0.1", port))
    srv.listen(8)
    print("WebSocket test server listening on ws://127.0.0.1:%d" % port)
    lock = threading.Lock()
    try:
        while True:
            conn, addr = srv.accept()
            threading.Thread(target=handle, args=(conn, addr, lock), daemon=True).start()
    except KeyboardInterrupt:
        print("\nbye")
    finally:
        srv.close()


if __name__ == "__main__":
    main()
