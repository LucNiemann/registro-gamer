#!/usr/bin/env python3
# Copyright (C) 2026 Luc Niemann — SPDX-License-Identifier: GPL-3.0-or-later
# As extensões que o vgmstream abre (formats.c) e que entram no player: fora as que já são de outro formato daqui (essas só vão
# para o vgmstream quando o motor de costume não abre) e as curtas ou genéricas, que encheriam as pastas do aparelho de arquivos
# que não são música. Uso: extensoes.py <pasta do vgmstream> <celular.html> → "NOVAS" e "REPETIDAS", separadas por |
import re, sys
s = open(sys.argv[1] + '/src/formats.c').read()
l = re.findall(r'^\s*"([^"]+)"', s.split('extension_list[] = {')[1].split('};')[0], re.M)
ja = set(re.search(r'var AUDIO\s*=\s*/\\\.\(\?:([^)]*)\)', open(sys.argv[2]).read())[1].split('|'))
FORA = set('''4 8 208 800 3ds ad ai al al2 an2 ao ap apc apm bar bank bin bk2 bo2 bx cat cbd2 cfn cd cd chd chk cks cps crd csa cx d2 da data dax dct
dec dic diva drm ds2 dvi dyx e4x eda ens exa fag fda fil fish fsv gcm gen gin gmd gms grn gsp hd2 hd3 hdr hdt ifs idx ild ima imx int isd ish itl
joe jstm kat kma l l00 lin lm0 lm1 lm2 lm3 lm4 lm5 lm6 lm7 lp lpk lse map mab mcg mds mhk mjh mi4 mic mpf mps ms msa msb msh mse mta mul mvb myspd
new no npsf oma nfx ogl oto ovb owp p04 p08 p16 p1d p2a p3d paf past patch3audio pcm pdt phd pk pos psb psh psn pth r rak ras rda res rkv rof rrds
rsm rst rxx s14 s3s s3v sag sam sb0 sb1 sb2 sb3 sb4 sb5 sb6 sb7 sbin sbr sig slb sc scd sch sd9 sdd sdf sdl sdp sdt sdx se seb sed seg sem sf0 sfs
sgb sgt sli sm0 sm4 sm5 sm6 sm7 smk smv snb son sph spm sps spt srcd ssd sth str stream sts stv svs sw sw2 switch sx tad tmx tra trk trs tun txth u0
uv v v0 vb vca vcb vds vdm vid vig vis vmu voi vp6 vpk vs vxn w wac wam was wax way wd wic wip wlv wmw wpd wsi wst wvd wve wvp wvs wvx wxh x xb xd xen
xhd xmd xmu xmv xnb xps xst xse zss ogv ps3 bkh cbx cxb csb lib mvx xbw p2bt abc ias sxd2'''.split()) - set('oma csb str sxd2 scd ps3 sch msb'.split())
novo = [x for x in l if x not in ja and x not in FORA and re.match(r'^[a-z0-9_]+$', x)]
print('|'.join(novo)); print('|'.join(x for x in l if x in ja))
