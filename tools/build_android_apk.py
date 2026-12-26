# -*- coding: utf-8 -*-
"""Build the ARlibraryGuide Android APK (manual aapt2/javac/d8/apksigner pipeline)."""
import os
import hashlib
import urllib.request
from pathlib import Path
import re
import shutil
import subprocess
import sys
import zipfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ANDROID = os.path.join(ROOT, "app", "android")
ASSETS = os.path.join(ROOT, "app", "assets")
BUILD = os.path.abspath(os.environ.get("LIBRARY_ANDROID_BUILD_DIR") or os.path.join(ROOT, "build"))
OUT = os.path.abspath(os.environ.get("LIBRARY_ANDROID_APK_OUT") or os.path.join(ROOT, "dist", "道图书馆-v0.14.apk"))
KEYSTORE = os.environ.get("LIBRARY_ANDROID_KEYSTORE") or os.path.join(ROOT, ".signing", "debug.keystore")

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
    print("+", args[0], flush=True)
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
    # Preserve legacy debug signing material BEFORE cleaning build output.
    legacy_key = os.path.join(BUILD, "debug.keystore")
    if not os.path.exists(KEYSTORE) and os.path.isfile(legacy_key):
        os.makedirs(os.path.dirname(KEYSTORE), exist_ok=True)
        shutil.copy2(legacy_key, KEYSTORE)
    if os.path.exists(BUILD):
        if os.environ.get("LIBRARY_ANDROID_BUILD_DIR"):
            raise SystemExit("指定的独立构建目录已存在；请使用新目录，不自动清理外部目录")
        if os.path.realpath(BUILD) != os.path.join(os.path.realpath(ROOT), "build"):
            raise SystemExit("拒绝清理工作区外路径")
        if os.path.commonpath([os.path.realpath(KEYSTORE), os.path.realpath(BUILD)]) == os.path.realpath(BUILD):
            raise SystemExit("签名密钥不能放在将被清理的build目录")
        shutil.rmtree(BUILD)
    os.makedirs(BUILD)
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    classes = os.path.join(BUILD, "classes")
    dex = os.path.join(BUILD, "dex")
    os.makedirs(classes)
    os.makedirs(dex)

    resources = os.path.join(BUILD, "res.zip")
    run([AAPT2, "compile", "--dir", os.path.join(ANDROID, "res"), "-o", resources])
    # Google ARCore 1.48.0, https://developers.google.com/ar/develop/terms
    aar = Path(BUILD) / "arcore.aar"
    if os.getenv("ARCORE_AAR"):
        shutil.copyfile(os.environ["ARCORE_AAR"], aar)
    else:
        urllib.request.urlretrieve("https://dl.google.com/dl/android/maven2/com/google/ar/core/1.48.0/core-1.48.0.aar", aar)
    if hashlib.sha256(aar.read_bytes()).hexdigest() != "219afa51796eb2ff12ce97706480ce5cf56d708eff68653ec0239536a722c265":
        raise SystemExit("ARCore SDK digest mismatch")
    with zipfile.ZipFile(aar) as z:
        z.extractall(Path(BUILD) / "ar")
    jar = os.path.join(BUILD, "ar", "classes.jar")
    arres = os.path.join(BUILD, "ar.zip")
    gen = os.path.join(BUILD,"generated")
    os.makedirs(gen)
    run([AAPT2,"compile","--dir",os.path.join(BUILD,"ar","res"),"-o",arres])
    unsigned = os.path.join(BUILD, "unsigned.apk")
    run([
        AAPT2, "link", "-o", unsigned,
        "-I", ANDROID_JAR,
        "--manifest", os.path.join(ANDROID, "AndroidManifest.xml"),
        "-A", ASSETS,
        "--min-sdk-version", "24",
        "--target-sdk-version", "34",
        "--java", gen, "--extra-packages","com.google.ar.core",resources,arres,
    ])

    java_files = [str(f) for f in Path(gen).rglob("*.java")]
    for root, _, files in os.walk(os.path.join(ANDROID, "java")):
        for f in files:
            if f.endswith(".java"):
                java_files.append(os.path.join(root, f))
    run([
        JAVAC, "-encoding", "UTF-8", "-source", "8", "-target", "8",
        "-bootclasspath", ANDROID_JAR,
        "-classpath", jar+os.pathsep+os.path.join(BUILD_TOOLS, "core-lambda-stubs.jar"),
        "-d", classes,
    ] + java_files)

    class_files = []
    for root, _, files in os.walk(classes):
        for f in files:
            if f.endswith(".class"):
                class_files.append(os.path.join(root, f))
    run([D8, "--lib", ANDROID_JAR, "--min-api", "24", "--output", dex, jar] + class_files)

    with zipfile.ZipFile(unsigned, "a", zipfile.ZIP_DEFLATED) as z:
        for lib in (Path(BUILD)/"ar"/"jni").glob("*/*.so"):
            z.write(lib,"lib/"+lib.parent.name+"/"+lib.name)
        z.write(os.path.join(dex, "classes.dex"), "classes.dex")

    aligned = os.path.join(BUILD, "aligned.apk")
    run([ZIPALIGN, "-f", "4", unsigned, aligned])

    if not os.path.isfile(KEYSTORE): raise SystemExit("请指定原签名文件")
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
    verified = run([APKSIGNER, "verify", "--print-certs", OUT])
    if "cfbf62ab57ac6b65758f7c982643e17682944ce9734df188a2907b943d9744a7" not in verified.stdout: raise SystemExit("非找架升级签名")
    baseline = os.path.join(ROOT, "dist", "道图找架-v0.2.apk")
    if os.path.isfile(baseline):
        prior = run([APKSIGNER, "verify", "--print-certs", baseline])
        pattern = r"Signer #1 certificate SHA-256 digest: ([0-9a-f]{64})"
        old_cert, new_cert = re.search(pattern, prior.stdout), re.search(pattern, verified.stdout)
        if not old_cert or not new_cert or old_cert.group(1) != new_cert.group(1):
            raise SystemExit("签名与已发布v0.2不一致，拒绝作为升级包交付；请指定正确的LIBRARY_ANDROID_KEYSTORE")
    run([AAPT2, "dump", "badging", OUT])
    print("APK:", OUT, os.path.getsize(OUT), "bytes", flush=True)


if __name__ == "__main__":
    main()
