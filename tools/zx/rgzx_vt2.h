// Copyright (C) 2026 Luc Niemann — SPDX-License-Identifier: GPL-3.0-or-later
#pragma once
#include "module/players/aym/aym_chiptune.h"
#include "parameters/container.h"
#include <string>
#include <vector>
struct Vt2 { Module::AYM::Chiptune::Ptr c; Parameters::Container::Ptr p; std::string titulo, autor; double relogio = 1750000, quadros = 48.828; };
std::vector<Vt2> abreVt2(const uint8_t* d, size_t n);
