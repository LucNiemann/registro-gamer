# Registro Gamer — extensões dos formatos raros (uma lista só para o player, os gadgets, o programa, o Tracker e o Studio)
# OMPT: libopenmpt 0.8.11 · XMP: libxmp · NUADE/TFMX: rg-raros.wasm (e o mesmo motor no programa) · ZX: rg-zx.wasm (viram VGM)
OMPT = '667 dsym fmt gtk gt2 symmod fst itp pt36 sfx2 stk oxm mdz mdr s3z xmz itz mptmz uax cba etx gmc puma tcb unic rtm as3m'.split()
XMP = ('xmf p40 p41 p50 p61 pm10 pm18 emod abk fnk liq mgt coco arch musx ac1d di eu fcm fuzz fuz gv hrt kris krs ksm np1 np2 np3 nru ntp p10 p18a p20 p40a p40b p41a p4x p50a p5x p60 p60a p61a p6x '
       'pha pm10c pm18a pm20 pm40 pmz polk pp10 pp20 pp21 pp30 ppk pr1 pr2 pru1 pru2 prun prun1 prun2 pwr pyg pygmy skyt snt star stpk stim tdd titanics tp1 tp2 tp3 unic2 wn xann zen crb fuchs').split()
TFMX = 'mdat tfx tfmx tfmxpro tfhd hip hipc hip7 s7g sog soc mcmd'.split()
NUADE = ('aam adsc amc aon aon4 aon8 aps ash ast avp bd bds bfc bp bp2 bp3 bsi bss bye cin core dl dl_deli dln dlm1 dlm2 dm dm1 dm2 dmu dmu2 dns dp dsc dsr dss dum dw dwold dz dzp ea '
         'ems emsv6 fc3 fc4 fred fw glue gm gray hd hot is is10 is20 jam jb jc jcb jcbo jd jmf jo jpn jpnd jt kh kim lme ma max mc mco mcr mcmd_org mg mii mk2 mkii mkiio ml mm4 mm8 mmdc mok mon '
         'mon_old mso mth mug mug2 mw osp pap powt psa pt pvp qc qpa rh rho riff rjp rk rkb s-c sa sas sb scn scr scumm sct sd2 sdr sg sid1 sid2 sj sjs sm sm1 sm2 sm3 smn smpro smus snk snx sonic '
         'spl ss st sun syn synmod thm tiny tme tmk tpu trc tro tron tronic vss wb zm sndmon').split()
# rgn.cpp: FMP do PC-98, Euphony do FM Towns, SGC, PreTracker SC68, Hippel COSO e Quartet do Atari ST, Magnetic Fields Packer (o TFMX do Atari ST é .tfmx, como o do Amiga)
NOVOS = 'opi ovi ozi eup sgc prt sc68 hst 4v 4q mfp'.split()
# rgo.cpp: SBStudio, SoundSmith/MegaTracker/NoiseTracker GS (Apple IIgs), Renoise, AY Amadeus, Skale, PlayerPRO, Beepola e MikMod (mad e mon têm outros donos)
NOVOS2 = 'pac ssmith mtp ntg xrns amad fxm skm madk bbsong uni'.split()
# motores à parte: Arkos Tracker (rg-arkos), Psycle (rg-psycle) e Delitracker Custom (rg-uade)
MAIS = 'aks psy cus cust'.split()
# rg-uade com o tocador do Amiga de cada formato; Arkos Tracker 3 (rg-at3: Starkos, SoundTrakker 128, ChipNSFX, WYZTracker); rg-mais:
# os que viram VGM, NSF, GBS, D00, MOD, XM ou DSM antes de tocar (CONV) e os que ele mesmo toca (PCM)
UADE = 'ymst uds lion arp jpo jpold fp dh pn doda cm qts hn mtp2 dmu3'.split()
AT3 = 'sks 128 chp wyz'.split()
CONV = 'ned mgb omf mxm cym strc fls fmf ftf d01 sig lem cal vib edl mgs mbm mpk opx'.split()
PCM = 'snd bsf sho smufi tss tsd vt kdm buz buz2 jxs bmx bmw mxtx axs brt t0ast pmd ixs sn sn2 mix'.split()
# vgmstream (rg-vgmstream.wasm; a lista sai de tools/vgmstream/extensoes.py): o áudio dos consoles mais novos
VGMS = '11k 2dx 2dx9 3do 9tav a3c aa3 aaf aax acb acm acx adc adm adm2 adp adpcm adpcmx ads adw adx afc afs2 agsc ahv aix akb amb amx as4 asbin asd asr at3 at9 at9psv atsl atsl3 atsl4 atslx atx aud audiopkg aus awa awc awd awx b1s baa baf bao baka bcstm bcwav bcv bdm bfstm bfwav bg00 bgm bgw bigrp bik bika binka bkr blk bnm bns bnsf brstm brstmspm brwav brwsd bsnd btsnd bvg bwav cads ckb ckd cnk cpk csb csmp cvs cwav cwv cxk cxs dcs ddsp de2 dmsg dsp dspw dtk dty eas emff enm eno esf ezw flx fsb fwav fwse g1l gbts gca gcub gcw ged genh gtd gwb gwm h4m hab hbd hca his hps hsf hvqm hvg hwx hx2 hx3 hxc hxd hxg hxx hwas hwb hwd iab iadp iap idmsf idsp idvi idwav idxma ikm ilf ilv imc is14 isb isws ivaud ivag ivb ivs ixa k2sb ka1a kces kcey km9 kmx kovs kno kns koe kraw ktac ktsl2asbin ktss kvs kwa laac ladpcm laif laiff laifc lac3 lasf lbin ldat ldt lep lflac lmp2 lmp3 lmp4 lmpc logg lopus lpcm lps lrmh lsf lstm lwav lwd lwma mc3 mca mcadpcm mdsp mib mio mogg mpdsp mpds msb msd msenc msf mss msv msvp msx mta2 mtaf mtt mups musc mwa mwv naac ndp nlsd nps nsa nsopus nub nub2 nusnub nus3audio nus3bank nwa nwav nxa nxms nxse nxopus ogg_ ogs oma omu oor opu opusnsw opusnx opusx pona ps3 ps3audio pwb qwv rpgmvo rsd rsf rsnd rsoundast rsoundsnd rsp rstm rvw rvws rwar rwav rws rwsd rwx sab sad saf sbk sbv scd se3 sfa sfl sgd shaa shsa skx smh sn0 snds sngw snr sns snu snz sod soundstream spk spsd spsis14 spsis22 spw sre srsa ss2 ssm ssp sspr sss ste ster strm sts_cp3 svag svg swag swar swav swd switch_audio sxd sxd2 sxd3 szd szd1 szd3 tgq tgv thp tsdse3 tsdse4 txtp ue4opus ueopus ueba ulw um3 usm utk va3 vab vag vai vam vas vbk vbx vgi vgs vgv vm4 vms vsf vsv waa wad waf wavc wavebatch wavm wavx wb2 wbd wbk wem wiive wp2 wsd wua wv2 wv6 wxv x360audio xa xa2 xa30 xai xag xau xav xma xma2 xsh xsf xsnd xsew xss xvag xwav xwb xopus xwc xwm xwma xws xwv ydsp ymf zic zsd zsm zwv vgmstream'.split()
# nomes que também são de outra coisa (md, dat, ps, tf...): só valem na frente do nome (md.musica)
SO_PREFIXO = 'md dat ps tf tw two one ex sc'.split()
ZX = 'asc as0 ayc ftc gtr psc pt1 pt2 sqt stc st1 st3 ts tfc tfd tf0 cop vt2 stp2 st11 st13 zxs'.split()
SUFIXOS = OMPT + XMP + TFMX + NUADE + NOVOS + NOVOS2 + ZX
# nome no jeito do Amiga: o tipo vem antes (mdat.turrican, mod.musica)
PREFIXOS = [x for x in dict.fromkeys(TFMX + NUADE + NOVOS + XMP + SO_PREFIXO + 'gmc puma unic mod med okt okta ahx thx hvl fc fc13 fc14 smod digi sfx mmd0 mmd1 mmd2 mmd3 dbm'.split()) if len(x) > 1]
RAROS = XMP + TFMX + NUADE + NOVOS + NOVOS2 + SO_PREFIXO
if __name__ == '__main__':
    import collections
    print([k for k, v in collections.Counter(SUFIXOS).items() if v > 1], len(SUFIXOS), len(PREFIXOS))
