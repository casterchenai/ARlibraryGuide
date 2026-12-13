# -*- coding: utf-8 -*-
"""Build the ARlibraryGuide Android APK (manual aapt2/javac/d8/apksigner pipeline)."""
import os
import shutil
import subprocess
import sys
import zipfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ANDROID = os.path.join(ROOT, "app", "android")
ASSETS = os.path.join(ROOT, "app", "assets")
BUILD = os.path.join(ROOT, "build")
OUT = os.path.join(ROOT, "dist", "道图找架-v0.2.apk")
KEYSTORE = os.path.join(BUILD, "debug.keystore")

# Priority: env ANDROID_SDK_ROOT / JAVA_HOME, then local android-build (handover workspace).
SDK = os.environ.get("ANDROID_SDK_ROOT") or os.environ.get("ANDROID_HOME") or os.path.join(ROOT, "android-build")
JDK = os.environ.get("JAVA_HOME") or os.path.join(SDK, "jdk", "jdk-17.0.21.1+2")
BUILD_TOOLS = os.path.join(SDK, "build-tools", "34.0.0")
PLATFORM = os.path.join(SDK, "platforms", "android-34")
ANDROID_JAR = os.path.join(PLATFORM, "android.jar")

JAVAC = os.path.join(JDK, "bin", "javac.exe")
KEYTOOL = os.path.join(JDK, "bin", "keytool.exe")
AAPT2 = os.path.join(BUILD_TOOLS, "aapt2.exe")
D8 = os.path.join(BUILD_TOOLS, "d8.bat")
ZIPALIGN = os.path.join(BUILD_TOOLS, "zipalign.exe")
APKSIGNER = os.path.join(BUILD_TOOLS, "apksigner.bat")

ENV = dict(os.environ)
ENV["JAVA_HOME"] = JDK
ENV["PATH"] = os.path.join(JDK, "bin") + os.pathsep + ENV.get("PATH", "")


def run(args, cwd=None):
    print("+", " ".join(args), flush=True)
    p = subprocess.run(args, cwd=cwd, env=ENV, capture_output=True, text=True,
                       encoding="utf-8", errors="replace")
    if p.stdout.strip():
        print(p.stdout.strip(), flush=True)
    if p.returncode != 0:
        print(p.stderr.strip(), file=sys.stderr, flush=True)
        raise SystemExit("failed: %s" % args[0])
    return p


def main():
    for path in (ANDROID_JAR, JAVAC, AAPT2, D8, ZIPALIGN, APKSIGNER):
        if not os.path.isfile(path):
            raise SystemExit("缺少构建工具：" + path + "\n请设置 ANDROID_SDK_ROOT/JAVA_HOME，或参考 docs/交接文档.md 安装 JDK 17 + SDK 34。")
    if os.path.exists(BUILD):
        shutil.rmtree(BUILD)
    os.makedirs(BUILD)
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    classes = os.path.join(BUILD, "classes")
    dex = os.path.join(BUILD, "dex")
    os.makedirs(classes)
    os.makedirs(dex)

    unsigned = os.path.join(BUILD, "unsigned.apk")
    run([
        AAPT2, "link", "-o", unsigned,
        "-I", ANDROID_JAR,
        "--manifest", os.path.join(ANDROID, "AndroidManifest.xml"),
        "-A", ASSETS,
        "--min-sdk-version", "24",
        "--target-sdk-version", "34",
        "--version-code", "2",
        "--version-name", "0.2",
    ])

    java_files = []
    for root, _, files in os.walk(os.path.join(ANDROID, "java")):
        for f in files:
            if f.endswith(".java"):
                java_files.append(os.path.join(root, f))
    run([
        JAVAC, "-encoding", "UTF-8", "-source", "8", "-target", "8",
        "-bootclasspath", ANDROID_JAR,
        "-d", classes,
    ] + java_files)

    class_files = []
    for root, _, files in os.walk(classes):
        for f in files:
            if f.endswith(".class"):
                class_files.append(os.path.join(root, f))
    run([D8, "--lib", ANDROID_JAR, "--min-api", "24", "--output", dex] + class_files)

    with zipfile.ZipFile(unsigned, "a", zipfile.ZIP_DEFLATED) as z:
        z.write(os.path.join(dex, "classes.dex"), "classes.dex")

    aligned = os.path.join(BUILD, "aligned.apk")
    run([ZIPALIGN, "-f", "4", unsigned, aligned])

    if not os.path.exists(KEYSTORE):
        os.makedirs(os.path.dirname(KEYSTORE), exist_ok=True)
        run([
            KEYTOOL, "-genkeypair", "-v",
            "-keystore", KEYSTORE,
            "-alias", "androiddebugkey",
            "-keyalg", "RSA", "-keysize", "2048", "-validity", "10000",
            "-storepass", "android", "-keypass", "android",
            "-dname", "CN=Android Debug,O=Android,C=US",
        ])

    if os.path.exists(OUT):
        os.remove(OUT)
    run([
        APKSIGNER, "sign",
        "--ks", KEYSTORE,
        "--ks-pass", "pass:android",
        "--key-pass", "pass:android",
        "--ks-key-alias", "androiddebugkey",
        "--out", OUT,
        aligned,
    ])
    run([APKSIGNER, "verify", "--print-certs", OUT])
    run([AAPT2, "dump", "badging", OUT])
    print("APK:", OUT, os.path.getsize(OUT), "bytes", flush=True)


if __name__ == "__main__":
    main()
