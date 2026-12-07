// Registro Gamer — motor de chiptune: VGM / VGZ / GYM / S98 / DRO
// Ligação própria do Registro Gamer em cima do libvgm (Valley Bell e colaboradores).
// A música toca sem parar (os loops repetem para sempre); quem decide a duração,
// o fade e o fim é o player do Registro Gamer (rg-player.js).
#include <stdlib.h>
#include <string.h>
#include <vector>
#include <string>
#include <emscripten.h>

extern "C" {
#include "stdtype.h"
#include "utils/DataLoader.h"
#include "utils/MemoryLoader.h"
#include "emu/SoundDevs.h"
#include "emu/EmuStructs.h"
#include "emu/SoundEmu.h"
}
#include "player/playerbase.hpp"
#include "player/playera.hpp"
#include "player/vgmplayer.hpp"
#include "player/s98player.hpp"
#include "player/droplayer.hpp"
#include "player/gymplayer.hpp"

namespace {

PlayerA* plr = NULL;
DATA_LOADER* loader = NULL;
UINT8* fileCopy = NULL;
std::vector<INT16> buf;
UINT32 sampleRate = 44100;
bool started = false;

// Uma "voz" é um canal de um chip; os canais de chips ligados (ex.: o AY dentro do YM2203)
// vêm depois dos canais do chip principal.
struct Voice { UINT32 devId; UINT8 linked; UINT8 chn; std::string name; std::string chip; };
std::vector<Voice> voices;
std::vector<UINT8> muted;
std::string scratch;

// emulador preferido por tipo de chip (FCC do núcleo; 0 = o padrão do libvgm)
UINT32 coreFor[0x100];

void unload() {
  if (plr) { if (started) plr->Stop(); plr->UnloadFile(); }
  started = false;
  if (loader) { DataLoader_Deinit(loader); loader = NULL; }
  if (fileCopy) { free(fileCopy); fileCopy = NULL; }
  voices.clear(); muted.clear();
}

void collectVoices() {
  voices.clear();
  PlayerBase* eng = plr->GetPlayer();
  if (!eng) return;
  std::vector<PLR_DEV_INFO> devs;
  eng->GetSongDeviceInfo(devs);
  for (size_t i = 0; i < devs.size(); i++) {
    const PLR_DEV_INFO& d = devs[i];
    bool linked = d.parentIdx != (UINT32)-1;
    UINT32 owner = linked ? devs[d.parentIdx].id : d.id;
    const char* chipName = d.devDecl && d.devDecl->name ? d.devDecl->name(d.devCfg) : SndEmu_GetDevName(d.type, 0x00, d.devCfg);
    std::string chip = chipName ? chipName : "Chip";
    if (linked) {
      const PLR_DEV_INFO& p = devs[d.parentIdx];
      const char* pn = p.devDecl && p.devDecl->name ? p.devDecl->name(p.devCfg) : NULL;
      if (pn) chip = std::string(pn);
    }
    if (!linked && d.instance != 0xFFFF && d.instance > 0) chip += " #" + std::to_string(d.instance + 1);
    UINT16 n = d.devDecl && d.devDecl->channelCount ? d.devDecl->channelCount(d.devCfg) : 0;
    const char** names = d.devDecl && d.devDecl->channelNames ? d.devDecl->channelNames(d.devCfg) : NULL;
    for (UINT16 c = 0; c < n && c < 32; c++) {
      Voice v; v.devId = owner; v.linked = linked ? 1 : 0; v.chn = (UINT8)c; v.chip = chip;
      v.name = names && names[c] ? names[c] : ("Ch " + std::to_string(c + 1));
      voices.push_back(v);
    }
  }
  muted.assign(voices.size(), 0);
}

void applyMutes() {
  PlayerBase* eng = plr ? plr->GetPlayer() : NULL;
  if (!eng) return;
  // junta as máscaras por chip
  std::vector<UINT32> ids;
  for (size_t i = 0; i < voices.size(); i++) {
    bool have = false; for (size_t k = 0; k < ids.size(); k++) if (ids[k] == voices[i].devId) have = true;
    if (!have) ids.push_back(voices[i].devId);
  }
  for (size_t k = 0; k < ids.size(); k++) {
    PLR_MUTE_OPTS mo; memset(&mo, 0, sizeof(mo));
    for (size_t i = 0; i < voices.size(); i++) {
      if (voices[i].devId != ids[k] || !muted[i]) continue;
      mo.chnMute[voices[i].linked] |= (1u << voices[i].chn);
    }
    eng->SetDeviceMuting(ids[k], mo);
  }
}

} // namespace

extern "C" {

EMSCRIPTEN_KEEPALIVE int rgm_vgm_open(const UINT8* data, UINT32 len, UINT32 rate) {
  if (!plr) {
    plr = new PlayerA();
    plr->RegisterPlayerEngine(new VGMPlayer);
    plr->RegisterPlayerEngine(new S98Player);
    plr->RegisterPlayerEngine(new DROPlayer);
    plr->RegisterPlayerEngine(new GYMPlayer);
  }
  unload();
  sampleRate = rate ? rate : 44100;
  if (plr->SetOutputSettings(sampleRate, 2, 16, 4096)) return 1;
  PlayerA::Config cfg = plr->GetConfiguration();
  cfg.masterVol = 0x10000;
  cfg.loopCount = 0;          // 0 = repete para sempre
  cfg.fadeSmpls = 0;
  cfg.endSilenceSmpls = 0;
  cfg.pbSpeed = 1.0;
  plr->SetConfiguration(cfg);
  fileCopy = (UINT8*)malloc(len);
  if (!fileCopy) return 2;
  memcpy(fileCopy, data, len);
  loader = MemoryLoader_Init(fileCopy, len);
  if (!loader) return 3;
  DataLoader_SetPreloadBytes(loader, 0x100);
  if (DataLoader_Load(loader)) return 4;
  if (plr->LoadFile(loader)) return 5;
  {
    PlayerBase* eng = plr->GetPlayer();
    std::vector<PLR_DEV_INFO> devs;
    if (eng) eng->GetSongDeviceInfo(devs);
    for (size_t i = 0; i < devs.size(); i++) {
      if (devs[i].parentIdx != (UINT32)-1 || !coreFor[devs[i].type]) continue;
      PLR_DEV_OPTS o;
      if (eng->GetDeviceOptions(devs[i].id, o)) PlayerBase::InitDeviceOptions(o);
      o.emuCore[0] = coreFor[devs[i].type];
      eng->SetDeviceOptions(devs[i].id, o);
    }
  }
  if (plr->Start()) return 6;
  started = true;
  collectVoices();
  return 0;
}

// Renderiza `frames` quadros em dois buffers float (esquerdo e direito).
// Devolve quantos quadros saíram (0 = acabou de vez).
EMSCRIPTEN_KEEPALIVE UINT32 rgm_vgm_render(float* outL, float* outR, UINT32 frames) {
  if (!plr || !started) { memset(outL, 0, frames * 4); memset(outR, 0, frames * 4); return 0; }
  if (buf.size() < frames * 2) buf.resize(frames * 2);
  UINT32 bytes = plr->Render(frames * 4, buf.data());
  UINT32 got = bytes / 4;
  for (UINT32 i = 0; i < got; i++) { outL[i] = buf[i * 2] / 65536.0f; outR[i] = buf[i * 2 + 1] / 65536.0f; }
  for (UINT32 i = got; i < frames; i++) { outL[i] = 0; outR[i] = 0; }
  return got;
}

EMSCRIPTEN_KEEPALIVE int rgm_vgm_ended(void) {
  return (!plr || !started) ? 1 : ((plr->GetState() & PLAYSTATE_FIN) ? 1 : 0);
}

EMSCRIPTEN_KEEPALIVE double rgm_vgm_pos_ms(void) {
  if (!plr || !started) return 0;
  return plr->GetCurTime(PLAYTIME_LOOP_INCL | PLAYTIME_TIME_FILE) * 1000.0;
}

EMSCRIPTEN_KEEPALIVE void rgm_vgm_seek_ms(double ms) {
  if (!plr || !started) return;
  PlayerBase* eng = plr->GetPlayer();
  if (!eng) return;
  UINT32 smpl = (UINT32)(ms / 1000.0 * eng->GetSampleRate() + 0.5);
  plr->Seek(PLAYPOS_SAMPLE, smpl);
  applyMutes();
}

EMSCRIPTEN_KEEPALIVE void rgm_vgm_set_speed(double s) {
  if (plr) plr->SetPlaybackSpeed(s > 0 ? s : 1.0);
}

EMSCRIPTEN_KEEPALIVE int rgm_vgm_voice_count(void) { return (int)voices.size(); }
EMSCRIPTEN_KEEPALIVE const char* rgm_vgm_voice_name(int i) {
  if (i < 0 || i >= (int)voices.size()) return "";
  return voices[i].name.c_str();
}
EMSCRIPTEN_KEEPALIVE const char* rgm_vgm_voice_chip(int i) {
  if (i < 0 || i >= (int)voices.size()) return "";
  return voices[i].chip.c_str();
}
EMSCRIPTEN_KEEPALIVE void rgm_vgm_mute(int i, int on) {
  if (i < 0 || i >= (int)voices.size()) return;
  muted[i] = on ? 1 : 0;
  applyMutes();
}

// Etiquetas do arquivo (TITLE, GAME, ARTIST...), em UTF-8
EMSCRIPTEN_KEEPALIVE const char* rgm_vgm_tag(const char* key) {
  scratch.clear();
  PlayerBase* eng = plr ? plr->GetPlayer() : NULL;
  if (!eng) return "";
  const char* const* t = eng->GetTags();
  for (; t && t[0]; t += 2) if (!strcmp(t[0], key)) { scratch = t[1] ? t[1] : ""; break; }
  return scratch.c_str();
}

EMSCRIPTEN_KEEPALIVE void rgm_vgm_set_core(int devType, UINT32 fcc) { if (devType >= 0 && devType < 0x100) coreFor[devType] = fcc; }

EMSCRIPTEN_KEEPALIVE void rgm_vgm_close(void) { unload(); }

}
