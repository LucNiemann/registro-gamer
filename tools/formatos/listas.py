# Registro Gamer — extensões dos formatos raros (uma lista só para o player, os gadgets, o programa, o Tracker e o Studio)
# OMPT: libopenmpt 0.8.11 · XMP: libxmp · NUADE/TFMX: rg-raros.wasm (e o mesmo motor no programa) · ZX: rg-zx.wasm (viram VGM)
OMPT = '667 dsym fmt gtk gt2 symmod fst itp pt36 sfx2 stk oxm mdz mdr s3z xmz itz mptmz uax cba etx gmc puma tcb unic rtm'.split()
XMP = ('xmf p40 p41 p50 p61 pm10 pm18 emod abk fnk liq mgt coco arch musx ac1d di eu fcm fuzz fuz gv hrt kris krs ksm np1 np2 np3 nru ntp p10 p18a p20 p40a p40b p41a p4x p50a p5x p60 p60a p61a p6x '
       'pha pm10c pm18a pm20 pm40 pmz polk pp10 pp20 pp21 pp30 ppk pr1 pr2 pru1 pru2 prun prun1 prun2 pwr pyg pygmy skyt snt star stpk stim tdd titanics tp1 tp2 tp3 unic2 wn xann zen crb').split()
TFMX = 'mdat tfx tfmx tfmxpro tfhd hip hipc hip7 s7g sog soc mcmd'.split()
NUADE = ('aam adsc amc aon aon4 aon8 aps ash ast avp bd bds bfc bp bp2 bp3 bsi bss bye cin core dl dl_deli dln dlm1 dlm2 dm dm1 dm2 dmu dmu2 dns dp dsc dsr dss dum dw dwold dz dzp ea '
         'ems emsv6 fc3 fc4 fred fw glue gm gray hd hot is is10 is20 jam jb jc jcb jcbo jd jmf jo jpn jpnd jt kh kim lme ma max mc mco mcr mcmd_org mg mii mk2 mkii mkiio ml mm4 mm8 mmdc mok mon '
         'mon_old mso mth mug mug2 mw osp pap powt psa pt pvp qc qpa rh rho riff rjp rk rkb s-c sa sas sb scn scr scumm sct sd2 sdr sg sid1 sid2 sj sjs sm sm1 sm2 sm3 smn smpro smus snk snx sonic '
         'spl ss st sun syn synmod thm tiny tme tmk tpu trc tro tron tronic vss wb zm sndmon').split()
# rgn.cpp: FMP do PC-98, Euphony do FM Towns, SGC, PreTracker SC68, Hippel COSO e Quartet do Atari ST, Magnetic Fields Packer (o TFMX do Atari ST é .tfmx, como o do Amiga)
NOVOS = 'opi ovi ozi eup sgc prt sc68 hst 4v 4q mfp'.split()
# nomes que também são de outra coisa (md, dat, ps, tf...): só valem na frente do nome (md.musica)
SO_PREFIXO = 'md dat ps tf tw two one ex sc'.split()
ZX = 'asc as0 ayc ftc gtr psc pt1 pt2 sqt stc st1 st3 ts tfc tfd tf0 cop'.split()
SUFIXOS = OMPT + XMP + TFMX + NUADE + NOVOS + ZX
# nome no jeito do Amiga: o tipo vem antes (mdat.turrican, mod.musica)
PREFIXOS = [x for x in dict.fromkeys(TFMX + NUADE + NOVOS + XMP + SO_PREFIXO + 'gmc puma unic mod med okt okta ahx thx hvl fc fc13 fc14 smod digi sfx mmd0 mmd1 mmd2 mmd3 dbm'.split()) if len(x) > 1]
RAROS = XMP + TFMX + NUADE + NOVOS + SO_PREFIXO
if __name__ == '__main__':
    import collections
    print([k for k, v in collections.Counter(SUFIXOS).items() if v > 1], len(SUFIXOS), len(PREFIXOS))
