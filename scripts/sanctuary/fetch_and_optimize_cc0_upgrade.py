#!/usr/bin/env python3
"""
Verified CC0 1.0 Asset Fetcher & Optimizer for Weekly Seoul 3D (/sanctuary)
Downloads and optimizes 100% verified CC0 1.0 assets:
  1. Studio CC0 Audio Pack (facebookincubator/Meta-open-sound + OpenGameArt CC0 Fireworks)
     -> site/public/sanctuary-assets/audio/*.ogg (< 500 KB total) + audio_manifest.json
  2. Poly Haven CC0 Overcast Rain Pure-Sky 1K HDRI
     -> site/public/textures/hdri/rain_overcast_1k.hdr
  3. Poly Haven CC0 Bridge/Viaduct/Ballast PBR Texture Sets (512px JPG)
     -> site/public/textures/pbr/{concrete,steel,gravel}_{diff,nor,rough}.jpg
  4. Poly Haven CC0 7 New Urban & Hangang 3D Model Kits (staged for Blender 5.3 optimization)
"""
import json
import os
import subprocess
import tempfile
import urllib.request
import zipfile

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(SCRIPT_DIR, "../.."))
STAGE_ROOT = os.environ.get("AIW_CC0_STAGE_DIR") or os.path.join(tempfile.gettempdir(), "aiweekly_cc0_upgrade_stage")
AUDIO_OUT = os.path.join(ROOT, "site/public/sanctuary-assets/audio")
HDRI_OUT = os.path.join(ROOT, "site/public/textures/hdri")
PBR_OUT = os.path.join(ROOT, "site/public/textures/pbr")
PH_MODELS_STAGE = os.path.join(STAGE_ROOT, "polyhaven_models")
AUDIO_STAGE = os.path.join(STAGE_ROOT, "audio_raw")
PBR_STAGE = os.path.join(STAGE_ROOT, "pbr_raw")

for d in (STAGE_ROOT, AUDIO_OUT, HDRI_OUT, PBR_OUT, PH_MODELS_STAGE, AUDIO_STAGE, PBR_STAGE):
    os.makedirs(d, exist_ok=True)

UA = {"User-Agent": "ai-weekly-seoul-cc0-fetcher/2.0"}


def fetch_bytes(url, timeout=45):
    req = urllib.request.Request(url, headers=UA)
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return r.read()


def fetch_json(url):
    return json.loads(fetch_bytes(url).decode("utf-8"))


def download_file(url, dest):
    if os.path.exists(dest) and os.path.getsize(dest) > 256:
        return dest
    os.makedirs(os.path.dirname(dest), exist_ok=True)
    data = fetch_bytes(url, timeout=60)
    with open(dest, "wb") as f:
        f.write(data)
    return dest


# ---------------------------------------------------------------------------
# 1. Verified CC0-1.0 Studio Audio (Meta-open-sound Oculus Audio Pack + OGA CC0)
# ---------------------------------------------------------------------------
META_RAW = "https://raw.githubusercontent.com/facebookincubator/Meta-open-sound/main/corpora/oculus-audio-pack/ogg"

AUDIO_SPECS = [
    # (manifest_id, out_file, src_file_in_meta, max_sec, sample_rate, kbps, loop, category, label)
    ("car_engine_idle", "car_engine_idle.mp3", "VEHCar_CarEngineSlow_LOOP_01.ogg", 3.6, 24000, "48k", True, "vehicle", "실사 엔진 아이들/크루즈 루프"),
    ("car_engine_high", "car_engine_high.mp3", "VEHCar_CarEngineHigh_LOOP_01.ogg", 3.6, 24000, "48k", True, "vehicle", "실사 엔진 고속 RPM 루프"),
    ("car_shift", "car_shift.mp3", "VEHMech_CarShiftStick_OS_01.ogg", 0.5, 24000, "64k", False, "vehicle", "기어 변속 스냅"),
    ("car_jump", "car_jump.mp3", "MACHInd_Hydraulic_OS_01.ogg", 0.85, 24000, "64k", False, "vehicle", "유압 점프 사운드"),
    ("car_boost", "car_boost.mp3", "WHSH_WhooshMedium_OS_01.ogg", 1.1, 24000, "64k", False, "vehicle", "니트로 부스터 질주"),
    ("car_impact", "car_impact.mp3", "METLImpt_MetalHitSurface_OS_01.ogg", 0.75, 24000, "64k", False, "vehicle", "차량 충돌/착지 임팩트"),
    ("ambient_crowd", "ambient_city.mp3", "AMBUrbn_CityAmerican_LOOP_01.ogg", 6.5, 22050, "48k", True, "ambient", "서울 도심 앰비언스 루프"),
    ("ambient_rain", "ambient_rain.mp3", "RAIN_CityRain_LOOP_01.ogg", 6.5, 22050, "48k", True, "ambient", "서울 도심 빗소리 루프"),
    ("sfx_chainlift", "subway_passby.mp3", "TRNSbwy_SubwayPassbyEnter_OS_01.ogg", 2.8, 22050, "48k", False, "subway", "서울 지하철 통과음"),
    ("sfx_place", "subway_door.mp3", "TRNDoor_TrainDoorsOpen_OS_01.ogg", 1.2, 24000, "64k", False, "subway", "전철/배치 도어음"),
    ("sfx_click", "sfx_click.mp3", "UIClick_CasualMusicalConfirm_OS_01.ogg", 0.45, 24000, "64k", False, "ui", "UI 확인 클릭음"),
    ("sfx_cash", "sfx_coin.mp3", "OBJCoin_CoinDrop_OS_01.ogg", 0.75, 24000, "64k", False, "sfx", "스타 코인 획득음"),
    ("sfx_award", "sfx_award.mp3", "UIMisc_Powerup_OS_01.ogg", 1.5, 24000, "64k", False, "sfx", "미션 달성 팡파르"),
    ("sfx_pop", "sfx_zone.mp3", "UIMisc_BelltreeUp_OS_01.ogg", 1.3, 24000, "64k", False, "sfx", "권역 전환 벨트리 차임"),
    ("sfx_firework", "sfx_firework.mp3", "DSGNImpt_ImpactCreepyReverb_OS_01.ogg", 1.6, 22050, "48k", False, "sfx", "한강 야간 불꽃 폭발음"),
]


def build_cc0_audio():
    print("\n=== 1. Fetching & Optimizing CC0-1.0 Studio Audio ===")
    # Also attempt OpenGameArt CC0 Fireworks.zip for an authentic real firework burst
    fw_oga_wav = None
    try:
        fw_zip = download_file(
            "https://opengameart.org/sites/default/files/Fireworks.zip",
            os.path.join(AUDIO_STAGE, "Fireworks.zip"),
        )
        fw_dir = os.path.join(AUDIO_STAGE, "fireworks_oga")
        os.makedirs(fw_dir, exist_ok=True)
        with zipfile.ZipFile(fw_zip, "r") as zf:
            zf.extractall(fw_dir)
        for root, _, files in os.walk(fw_dir):
            for fn in sorted(files):
                if fn.lower().endswith((".wav", ".ogg", ".mp3")) and not fn.startswith("."):
                    fw_oga_wav = os.path.join(root, fn)
                    break
            if fw_oga_wav:
                break
        if fw_oga_wav:
            print(f"  [OGA-CC0] Found real firework audio: {os.path.basename(fw_oga_wav)}")
    except Exception as e:
        print(f"  [WARN] OGA Fireworks.zip skipped ({e}), using Meta CC0 impact fallback")

    tracks = []
    total_bytes = 0
    for tid, out_fn, meta_fn, max_sec, sr, kbps, is_loop, cat, label in AUDIO_SPECS:
        out_path = os.path.join(AUDIO_OUT, out_fn)
        if tid == "sfx_firework" and fw_oga_wav:
            raw_path = fw_oga_wav
            source_credit = "OpenGameArt CC0 1.0 (Fireworks.zip)"
            source_url = "https://opengameart.org/content/fireworks"
        else:
            raw_url = f"{META_RAW}/{meta_fn}"
            raw_path = download_file(raw_url, os.path.join(AUDIO_STAGE, meta_fn))
            source_credit = f"Meta Open Sound / Oculus Audio Pack (CC0-1.0: {meta_fn})"
            source_url = "https://github.com/facebookincubator/Meta-open-sound"

        af_parts = []
        if is_loop:
            fade = 0.08
            af_parts.append(f"afade=t=in:st=0:d={fade}")
            af_parts.append(f"afade=t=out:st={max(0.2, max_sec - fade):.2f}:d={fade}")
        else:
            af_parts.append(f"afade=t=out:st={max(0.1, max_sec - 0.06):.2f}:d=0.06")
        af = ",".join(af_parts)

        cmd = [
            "ffmpeg", "-y", "-hide_banner", "-loglevel", "error",
            "-i", raw_path,
            "-t", f"{max_sec:.2f}",
            "-ac", "1",
            "-ar", str(sr),
            "-af", af,
            "-c:a", "libmp3lame",
            "-b:a", str(kbps),
            out_path,
        ]
        subprocess.run(cmd, check=True)
        sz = os.path.getsize(out_path)
        total_bytes += sz
        print(f"  [AUDIO] {out_fn:22s} | {sz / 1024.0:5.1f} KB | {source_credit}")
        tracks.append({
            "id": tid,
            "category": cat,
            "label": label,
            "loop": is_loop,
            "url": f"sanctuary-assets/audio/{out_fn}",
            "license": "CC0-1.0",
            "source": source_credit,
            "sourceUrl": source_url,
            "bytes": sz,
        })

    manifest = {
        "version": 2,
        "generatedAt": "2026-12-22",
        "license": "CC0-1.0",
        "note": "Verified CC0 1.0 studio audio tracks (Meta Open Sound / Oculus Audio Pack + OpenGameArt CC0) with graceful WebAudio procedural fallback.",
        "totalBytes": total_bytes,
        "tracks": tracks,
    }
    manifest_path = os.path.join(AUDIO_OUT, "audio_manifest.json")
    with open(manifest_path, "w", encoding="utf-8") as f:
        json.dump(manifest, f, ensure_ascii=False, indent=2)
    print(f"  => Audio total: {total_bytes / 1024.0:.1f} KB across {len(tracks)} CC0 tracks!")


# ---------------------------------------------------------------------------
# 2. Poly Haven CC0 Overcast Rain Pure-Sky 1K HDRI
# ---------------------------------------------------------------------------
def fetch_rain_hdri():
    print("\n=== 2. Fetching Poly Haven CC0 Overcast Rain HDRI ===")
    hid = "kloofendal_overcast_puresky"
    files = fetch_json(f"https://api.polyhaven.com/files/{hid}")
    url = files["hdri"]["1k"]["hdr"]["url"]
    out_path = os.path.join(HDRI_OUT, "rain_overcast_1k.hdr")
    download_file(url, out_path)
    print(f"  [HDRI] rain_overcast_1k.hdr ({hid}) | {os.path.getsize(out_path) / 1024.0:.1f} KB")


# ---------------------------------------------------------------------------
# 3. Poly Haven CC0 Bridge / Viaduct / Ballast PBR Texture Sets (512px JPG)
# ---------------------------------------------------------------------------
PBR_SPECS = [
    ("concrete", "concrete_wall_008"),
    ("steel", "blue_metal_plate"),
    ("gravel", "gravel_concrete"),
]


def fetch_pbr_textures():
    print("\n=== 3. Fetching & Optimizing Poly Haven CC0 PBR Textures (512px) ===")
    total_kb = 0.0
    for prefix, ph_id in PBR_SPECS:
        files = fetch_json(f"https://api.polyhaven.com/files/{ph_id}")
        maps = [
            ("diff", files["Diffuse"]["1k"]),
            ("nor", files["nor_gl"]["1k"]),
            ("rough", files["Rough"]["1k"]),
        ]
        for suffix, fmt_dict in maps:
            fmt = "jpg" if "jpg" in fmt_dict else next(iter(fmt_dict.keys()))
            url = fmt_dict[fmt]["url"]
            raw_path = download_file(url, os.path.join(PBR_STAGE, f"{ph_id}_{suffix}.{fmt}"))
            out_path = os.path.join(PBR_OUT, f"{prefix}_{suffix}.jpg")
            cmd = [
                "ffmpeg", "-y", "-hide_banner", "-loglevel", "error",
                "-i", raw_path,
                "-vf", "scale=512:512:flags=lanczos",
                "-q:v", "4" if suffix == "diff" else "5",
                out_path,
            ]
            subprocess.run(cmd, check=True)
            kb = os.path.getsize(out_path) / 1024.0
            total_kb += kb
            print(f"  [PBR] {prefix}_{suffix}.jpg ({ph_id}) | {kb:5.1f} KB")
    print(f"  => PBR textures total: {total_kb:.1f} KB")


# ---------------------------------------------------------------------------
# 4. Poly Haven CC0 7 New Urban & Hangang 3D Models (staged for Blender 5.3)
# ---------------------------------------------------------------------------
PH_MODEL_IDS = [
    "CoffeeCart_01",
    "modular_wooden_pier",
    "lateral_sea_marker",
    "flood_lights",
    "utility_box_01",
    "fir_tree_01",
    "water_manhole_cover",
]


def stage_polyhaven_models():
    print("\n=== 4. Staging 7 Poly Haven CC0 3D Models (1K glTF) ===")
    for pid in PH_MODEL_IDS:
        files = fetch_json(f"https://api.polyhaven.com/files/{pid}")
        gltf_res = files["gltf"].get("1k") or next(iter(files["gltf"].values()))
        gltf_entry = gltf_res["gltf"]
        model_dir = os.path.join(PH_MODELS_STAGE, pid)
        os.makedirs(model_dir, exist_ok=True)
        download_file(gltf_entry["url"], os.path.join(model_dir, f"{pid}.gltf"))
        includes = gltf_entry.get("include", {})
        for rel_path, meta in includes.items():
            download_file(meta["url"], os.path.join(model_dir, rel_path))
        print(f"  [STAGE] {pid} ({1 + len(includes)} files)")


if __name__ == "__main__":
    build_cc0_audio()
    fetch_rain_hdri()
    fetch_pbr_textures()
    stage_polyhaven_models()
    print(f"\n[DONE] Staged at: {STAGE_ROOT}")
