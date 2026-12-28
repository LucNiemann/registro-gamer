// Registro Gamer: o mínimo da classe Copl do AdPlug (as escritas viram VGM)
#pragma once
class Copl { public: enum ChipType { TYPE_OPL2, TYPE_OPL3, TYPE_DUAL_OPL2 }; Copl() : currChip(0), currType(TYPE_OPL2) {} virtual ~Copl() {} virtual void write(int, int) = 0; virtual void setchip(int n) { if (n < 2) currChip = n; } virtual int getchip() { return currChip; } virtual void init() = 0; ChipType gettype() { return currType; } virtual void update(short*, int) {} protected: int currChip; ChipType currType; };
