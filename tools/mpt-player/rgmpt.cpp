// Copyright (C) 2026 Luc Niemann — SPDX-License-Identifier: GPL-3.0-or-later
// onde a música recomeça depois do fim (segundos; 0 = do começo). O libopenmpt 0.7 não informa isso pela API dele.
#include "common/stdafx.h"
#include "libopenmpt/libopenmpt_internal.h"
#include "libopenmpt/libopenmpt.hpp"
#include "libopenmpt/libopenmpt_impl.hpp"
#include "libopenmpt/libopenmpt.h"
#include "soundlib/Sndfile.h"
struct openmpt_module { openmpt_log_func logfunc; void* loguser; openmpt_error_func errfunc; void* erruser; int error; const char* error_message; openmpt::module_impl* impl; };
namespace { struct Abre : openmpt::module_impl { static OpenMPT::CSoundFile& f(openmpt::module_impl* m) { return *static_cast<Abre*>(m)->m_sndFile; } }; }
extern "C" double rgm_mpt_intro(openmpt_module* m) {
  auto& s = Abre::f(m->impl); OpenMPT::ORDERINDEX r = s.Order().GetRestartPos();
  if (!r) return 0;
  auto v = s.GetLength(OpenMPT::eNoAdjust, OpenMPT::GetLengthTarget(r, 0));
  return v.empty() || !v.back().targetReached ? 0 : v.back().duration;
}
