# -*- coding: utf-8 -*-
"""make_sprites.py — 把设备贴图打包成 src/sprites.js

从 03_设计图/images_高清版 读取 CATALOG 设备对应的 PNG，
压缩为 WebP（保留透明通道）→ base64 data URL，写入 src/sprites.js。
页面以 file:// 双击打开也能直接加载，绕开 WebGL 对本地图片的跨域限制。
内容相同的贴图自动去重（多个设备名共享一个纹理）。

运行：  python tools/make_sprites.py
输出：  src/sprites.js（供 index.html 在 devices.js 之后引入）
"""
import base64
import hashlib
import io
import os
import sys

try:
    from PIL import Image
except ImportError:
    sys.exit("需要 Pillow：pip install pillow")

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))   # 07_3D场景
IMG_DIR = os.path.join(os.path.dirname(ROOT), "03_设计图", "images_高清版")
OUT = os.path.join(ROOT, "src", "sprites.js")
MAX_EDGE = 256          # 设备图标面板最大边长（px）

# CATALOG 设备名（与 devices.js 保持一致）→ 贴图文件名（None = 暂缺）
CATALOG_NAMES = [
    # zigbee
    "315M信号转发器", "智能农业数据采集器", "协调器", "电源",
    # env
    "CO2浓度传感器(433MHz)", "LoRaPM2.5传感器", "LoRa人体感应传感器",
    "LoRa光照传感器", "LoRa温湿度传感器", "LoRa震动传感器", "PM10传感器",
    "PM2.5传感器", "PM2.5传感器(NB-IoT)", "PM2.5传感器(蓝牙)",
    "人体传感器(WiFi)", "人体传感器(NB-IoT)", "位移传感器", "光敏电阻传感器",
    "光照传感器(433MHz)", "光照传感器(NB-IoT)", "光照传感器(WiFi)",
    "光照传感器(蓝牙)", "光电旋转编码器", "内遮阳", "加热", "喷灌",
    "土壤温湿度传感器(433MHz)", "声音传感器", "外遮阳", "天窗", "扭矩传感器",
    "拉压力传感器", "无线遥控开关", "智能插座", "气压传感器", "水帘",
    "温湿度传感器", "温湿度传感器(433MHz)", "温湿度传感器(NB-IoT)",
    "温湿度传感器(WiFi)", "温湿度传感器(蓝牙)", "激光测距传感器", "灯",
    "热偶传感器", "空气净化器", "红外热感传感器", "角度传感器",
    "超声波液位传感器", "转速传感器", "震动传感器", "震动传感器(NB-IoT)",
    "震动传感器(蓝牙)", "加湿器", "排风扇", "电动窗帘", "电动窗帘(WiFi)",
    "空调", "风扇",
    # network
    "DTU-串口转Socket", "条形码", "PC", "WiFi路由器", "网关(433MHz)",
    "网关(WiFi)", "蓝牙网关",
    # personnel
    "LoRa网关", "RFID 125K读写器", "RFID125K卡片", "RFID125K控制器",
    "RFID125K门禁", "RFID14443卡片", "RFID14443读写器", "RFID15693卡片",
    "RFID15693多路复用器", "RFID15693天线", "RFID15693读写器",
    "RFID18000卡片", "RFID18000读写器", "RFID2.4G卡片", "串口数码屏",
    "二维码", "应急按钮", "扫码枪", "数码管", "数码管(NB-IoT)",
    "数码管(WiFi)", "数码管(蓝牙)", "有源2.4G读卡器", "电磁锁", "门磁报警器",
    "LoRa继电器", "继电器", "继电器(433MHz)", "继电器(NB-IoT)",
    "继电器(WiFi)", "继电器(蓝牙)", "蜂鸣器",
    # security
    "LoRa烟雾传感器", "液化石油气传感器", "火焰传感器", "烟雾传感器",
    "烟雾传感器(433MHz)", "烟雾传感器(NB-IoT)", "烟雾传感器(WiFi)",
    "烟雾传感器(蓝牙)", "电容接近开关", "电感式接近开关", "红外反射开关",
    "红外对射光栅", "红外传感器(蓝牙)",
]

# 贴图文件名与设备名不一致时的映射
RENAMES = {
    "CO2浓度传感器(433MHz)": "二氧化碳传感器.png",
    "人体传感器(NB-IoT)": "人体感应传感器(NB-IoT).png",
    "无线遥控开关": "不确定_空白贴图（原无线遥控开关）.png",
    "空气净化器": "不确定_空气开关（原空气净化器）.png",
    "RFID125K门禁": "不确定_门磁（原RFID125K门禁）.png",
}


def encode(path):
    """读 PNG → RGBA → 缩到 ≤256 → WebP bytes，返回 (mime, raw) 或 None"""
    try:
        im = Image.open(path).convert("RGBA")
    except Exception as e:
        print("  读取失败 %s: %s" % (os.path.basename(path), e))
        return None
    if max(im.size) > MAX_EDGE:
        im.thumbnail((MAX_EDGE, MAX_EDGE), Image.LANCZOS)
    buf = io.BytesIO()
    try:
        im.save(buf, "WEBP", quality=92, method=4)
        return ("image/webp", buf.getvalue())
    except Exception:
        buf = io.BytesIO()
        im.save(buf, "PNG", optimize=True)
        return ("image/png", buf.getvalue())


def main():
    if not os.path.isdir(IMG_DIR):
        sys.exit("贴图目录不存在：%s" % IMG_DIR)
    blobs = {}          # key -> "data:<mime>;base64,..."
    hash_key = {}       # md5 -> key
    entries = {}        # 设备名 -> key
    missing = []
    for name in CATALOG_NAMES:
        fn = RENAMES.get(name, name + ".png")
        path = os.path.join(IMG_DIR, fn)
        if not os.path.exists(path):
            missing.append(name)
            continue
        r = encode(path)
        if not r:
            missing.append(name)
            continue
        mime, raw = r
        h = hashlib.md5(raw).hexdigest()[:12]
        if h not in hash_key:
            key = "s%d" % len(hash_key)
            hash_key[h] = key
            blobs[key] = "data:%s;base64,%s" % (mime, base64.b64encode(raw).decode("ascii"))
        entries[name] = hash_key[h]

    lines = []
    lines.append("/* ============================================================")
    lines.append(" * sprites.js — 设备实景贴图注册表（由 tools/make_sprites.py 自动生成）")
    lines.append(" * %d 个设备名 / %d 张去重纹理；缺贴图设备保留绿色铭牌占位" % (len(entries), len(blobs)))
    if missing:
        lines.append(" * 暂缺贴图（%d 类）：%s" % (len(missing), "、".join(missing)))
    lines.append(" * ============================================================ */")
    lines.append("(function (W) {")
    lines.append("  'use strict';")
    lines.append("  var B = {")
    for k in sorted(blobs, key=lambda s: int(s[1:])):
        lines.append("    %s: '%s'," % (json_key(k), blobs[k]))
    lines.append("  };")
    lines.append("  var M = {")
    for name in CATALOG_NAMES:
        if name in entries:
            lines.append("    %s: %s," % (json_key(name), json_key(entries[name])))
    lines.append("  };")
    lines.append("  if (!W.DEV) W.DEV = { SPRITES: {} };")
    lines.append("  Object.keys(M).forEach(function (n) { W.DEV.SPRITES[n] = B[M[n]]; });")
    lines.append("})(window.WH = window.WH || {});")
    with open(OUT, "w", encoding="utf-8") as f:
        f.write("\n".join(lines) + "\n")

    print("写入 %s" % OUT)
    print("设备名 %d 个 / 去重纹理 %d 张 / 暂缺 %d 类" % (len(entries), len(blobs), len(missing)))
    print("文件大小 %.2f MB" % (os.path.getsize(OUT) / 1048576.0))
    if missing:
        print("暂缺：%s" % "、".join(missing))


def json_key(s):
    """对象键安全引号（键里只有中文/字母/().- 空格，无需转义）"""
    return "'" + s.replace("\\", "\\\\").replace("'", "\\'") + "'"


if __name__ == "__main__":
    main()
