#!/usr/bin/env python3
"""零依赖 TCP 遥测模拟器（对接数字孪生的 TCP 通道）

用法:
    python tools/tcp_echo_server.py 8000

每秒向所有客户端推送一行 JSON；同时把客户端发来的每一行打印出来。
用于在没有真实仿真平台时验证 TCP 连接、告警规则、历史落库与 3D 联动。

推送字段故意包含：
  device / zone   —— 驱动场景光环定位
  temp / cold / humidity / pm25 —— 驱动环境读数
  alarm           —— 每 20 秒触发一次显式告警（验证告警横幅与系统通知）
"""
import json
import random
import socket
import socketserver
import sys
import time
import threading

ZONES = ["A", "B", "C", "D", "E", "F"]
CLIENTS = []
LOCK = threading.Lock()


def payload(seq: int) -> str:
    zone = random.choice(ZONES)
    temp = round(22 + random.uniform(-1.2, 1.6), 1)
    cold = round(4.5 + random.uniform(-0.8, 0.9), 1)
    hum = random.randint(50, 62)
    pm = random.randint(20, 38)
    frame = {
        "device": f"TEMP-{zone}01",
        "zone": zone,
        "temp": temp,
        "cold": cold,
        "humidity": hum,
        "pm25": pm,
        "seq": seq,
        "ts": time.strftime("%Y-%m-%dT%H:%M:%S"),
    }
    # 每 20 帧插入一次「持续 5 秒越限 + 首帧显式告警」，同时验证阈值规则与显式告警
    phase = seq % 20
    if phase in (0, 1, 2, 3, 4):
        frame["temp"] = 31.6
    if phase == 0:
        frame["alarm"] = True
        frame["level"] = "P1"
        frame["message"] = "A 区温度超上限（模拟告警）"
    return json.dumps(frame, ensure_ascii=False)


class Handler(socketserver.BaseRequestHandler):
    def handle(self):
        with LOCK:
            CLIENTS.append(self.request)
        print(f"[TCP] 客户端接入 {self.client_address}")
        try:
            while True:
                data = self.request.recv(4096)
                if not data:
                    break
                for line in data.decode("utf-8", "replace").splitlines():
                    if line.strip():
                        print(f"[TCP][RX] {line.strip()}")
        except OSError:
            pass
        finally:
            with LOCK:
                if self.request in CLIENTS:
                    CLIENTS.remove(self.request)
            print(f"[TCP] 客户端断开 {self.client_address}")


def broadcaster():
    seq = 0
    while True:
        time.sleep(1.0)
        seq += 1
        line = (payload(seq) + "\n").encode("utf-8")
        with LOCK:
            dead = []
            for c in CLIENTS:
                try:
                    c.sendall(line)
                except OSError:
                    dead.append(c)
            for c in dead:
                if c in CLIENTS:
                    CLIENTS.remove(c)


def main():
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8000
    socketserver.ThreadingTCPServer.allow_reuse_address = True
    server = socketserver.ThreadingTCPServer(("127.0.0.1", port), Handler)
    server.daemon_threads = True
    threading.Thread(target=broadcaster, daemon=True).start()
    print(f"[TCP] 遥测模拟器已启动 127.0.0.1:{port}（每秒一帧，每 20 帧一次告警）")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\n[TCP] 已停止")


if __name__ == "__main__":
    main()
