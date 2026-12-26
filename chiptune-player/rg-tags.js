/* Chiptune Player — tags (etiquetas) dos arquivos de música: ler, editar e baixar. Usado pelo player e pelo editor (tags.html)
   Copyright (C) 2026 Luc Niemann — https://github.com/LucNiemann/chiptune-player
   SPDX-License-Identifier: GPL-3.0-or-later
   Licença GPL 3 com termos adicionais de crédito (seção 7): veja ADDITIONAL-TERMS.md no repositório. */
(function () {
  'use strict';
  if (window.rgTagsMake) return;
  function rgT(p, e) { return typeof window.rgT === 'function' ? window.rgT(p, e) : p; }
  // ── Tags de áudio gravado: MP3 (ID3), FLAC, OGG/Opus, M4A, WAV, AIFF, WMA, APE/WavPack/Musepack/TAK/TTA, DSF ──
  // Só o que a pessoa mudou é trocado: o resto das etiquetas (letra, ReplayGain, MusicBrainz...) e o som ficam iguais.
  // le(b, ext) → {fmt, campos, grava(valores, capa), capa:{mime,dados}|null, temCapa:true} ou null se o formato não é daqui
  var rgTagsAudio=(function(){
    function L(p,e){ return rgT(p,e); }
    var CAMPOS=[['title','M\u00fasica','Title'],['artist','Artista','Artist'],['album','\u00c1lbum','Album'],['albumartist','Artista do \u00e1lbum','Album artist'],['track','Faixa (ex.: 3/12)','Track (e.g. 3/12)'],['disc','Disco (ex.: 1/2)','Disc (e.g. 1/2)'],
      ['date','Ano','Year'],['genre','G\u00eanero','Genre'],['composer','Compositor','Composer'],['comment','Coment\u00e1rio','Comment']];
    var K=CAMPOS.map(function(c){ return c[0]; });
    function monta(fmt,v,grava,capa,temCapa,so){ return {fmt:fmt,audio:true,campos:CAMPOS.filter(function(c){ return !so||so.indexOf(c[0])>=0; }).map(function(c){ return {k:c[0],label:L(c[1],c[2]),v:v[c[0]]||'',edit:true,multi:c[0]==='comment'}; }),grava:grava,capa:capa||null,temCapa:temCapa!==false}; }
    function asc(b,o,n){ var s=''; for(var i=o;i<o+n&&i<b.length;i++) s+=String.fromCharCode(b[i]); return s; }
    function de(s){ var a=new Uint8Array(s.length); for(var i=0;i<s.length;i++) a[i]=s.charCodeAt(i)&255; return a; }
    function utf(s){ return new TextEncoder().encode(String(s)); }
    function ut8(b){ return new TextDecoder('utf-8').decode(b); }
    function junta(l){ var n=0; l.forEach(function(x){ n+=x.length; }); var o=new Uint8Array(n), p=0; l.forEach(function(x){ o.set(x,p); p+=x.length; }); return o; }
    function be(b,o,n){ var v=0; for(var i=0;i<n;i++) v=v*256+(b[o+i]||0); return v; }
    function le(b,o,n){ var v=0; for(var i=n-1;i>=0;i--) v=v*256+(b[o+i]||0); return v; }
    function pbe(v,n){ var a=new Uint8Array(n); for(var i=n-1;i>=0;i--){ a[i]=v%256; v=Math.floor(v/256); } return a; }
    function ple(v,n){ return pbe(v,n).reverse(); }
    function mimeDe(d){ return d[0]===0xFF&&d[1]===0xD8?'image/jpeg':d[0]===0x89&&d[1]===0x50?'image/png':d[0]===0x47&&d[1]===0x49?'image/gif':asc(d,8,4)==='WEBP'?'image/webp':'image/jpeg'; }
    // ── ID3v2 (MP3, AAC, AIFF, DSF e o pedaço "id3 " do WAV) ──
    var ID3={title:'TIT2',artist:'TPE1',album:'TALB',albumartist:'TPE2',track:'TRCK',disc:'TPOS',genre:'TCON',composer:'TCOM'};
    var V22={TT2:'TIT2',TP1:'TPE1',TAL:'TALB',TP2:'TPE2',TRK:'TRCK',TPA:'TPOS',TCO:'TCON',TCM:'TCOM',TYE:'TYER',COM:'COMM',PIC:'APIC',ULT:'USLT',TEN:'TENC',TCR:'TCOP',TBP:'TBPM',TSS:'TSSE',TXX:'TXXX',TT1:'TIT1',TT3:'TIT3',TP3:'TPE3',TP4:'TPE4',TLA:'TLAN',TLE:'TLEN',TOA:'TOPE',TPB:'TPUB',TRC:'TSRC',TSA:'TSOA',TST:'TSOT',TSP:'TSOP',WXX:'WXXX',CNT:'PCNT',UFI:'UFID'};
    var GEN='Blues|Classic Rock|Country|Dance|Disco|Funk|Grunge|Hip-Hop|Jazz|Metal|New Age|Oldies|Other|Pop|R&B|Rap|Reggae|Rock|Techno|Industrial|Alternative|Ska|Death Metal|Pranks|Soundtrack|Euro-Techno|Ambient|Trip-Hop|Vocal|Jazz+Funk|Fusion|Trance|Classical|Instrumental|Acid|House|Game|Sound Clip|Gospel|Noise|Alternative Rock|Bass|Soul|Punk|Space|Meditative|Instrumental Pop|Instrumental Rock|Ethnic|Gothic|Darkwave|Techno-Industrial|Electronic|Pop-Folk|Eurodance|Dream|Southern Rock|Comedy|Cult|Gangsta|Top 40|Christian Rap|Pop/Funk|Jungle|Native US|Cabaret|New Wave|Psychedelic|Rave|Showtunes|Trailer|Lo-Fi|Tribal|Acid Punk|Acid Jazz|Polka|Retro|Musical|Rock & Roll|Hard Rock'.split('|');
    function sync(b,o){ return (b[o]&127)*2097152+(b[o+1]&127)*16384+(b[o+2]&127)*128+(b[o+3]&127); }
    function psync(v){ return new Uint8Array([v>>21&127,v>>14&127,v>>7&127,v&127]); }
    function dessinc(b){ var o=[], i=0; for(;i<b.length;i++){ o.push(b[i]); if(b[i]===0xFF&&b[i+1]===0) i++; } return new Uint8Array(o); }
    function texto(e,b){ try{ if(e===3) return ut8(b); if(e===1||e===2){ var bom=b[0]===0xFF&&b[1]===0xFE, bg=b[0]===0xFE&&b[1]===0xFF; return new TextDecoder(bom||(!bg&&e===1)?'utf-16le':'utf-16be').decode(bom||bg?b.subarray(2):b); } }catch(x){} return new TextDecoder('windows-1252').decode(b); }
    function fimTexto(e,b,o){ if(e===1||e===2){ while(o+1<b.length&&(b[o]||b[o+1])) o+=2; return [o,o+2]; } while(o<b.length&&b[o]) o++; return [o,o+1]; }
    function id3Le(b,o){   // {v, quadros:[{id,fl,d}], tam} a partir de o, ou null
      if(asc(b,o,3)!=='ID3') return null;
      var ver=b[o+3], fl=b[o+5], tam=sync(b,o+6), d=b.subarray(o+10,o+10+tam), q=[], p=0; if(ver<2||ver>4) return null;
      if((fl&0x80)&&ver<4) d=dessinc(d);
      if((fl&0x40)&&ver>2) p=ver===4?sync(d,0):be(d,0,4)+4;
      while(p+(ver===2?6:10)<=d.length&&d[p]){
        var id=asc(d,p,ver===2?3:4), n, f=0; if(!/^[A-Z0-9 ]+$/.test(id)) break;
        if(ver===2){ n=be(d,p+3,3); p+=6; } else { n=ver===4?sync(d,p+4):be(d,p+4,4); if(ver===4&&be(d,p+4,4)!==n&&p+10+n<d.length&&!/^[A-Z0-9]{4}$/.test(asc(d,p+10+n,4))&&d[p+10+n]){ var n2=be(d,p+4,4); if(p+10+n2===d.length||/^[A-Z0-9]{4}$/.test(asc(d,p+10+n2,4))||!d[p+10+n2]) n=n2; } f=be(d,p+8,2); p+=10; }
        if(p+n>d.length) break;
        var x=d.slice(p,p+n); p+=n;
        if(ver===2){ if(!V22[id]) continue; if(id==='PIC'){ var im=asc(x,1,3).toUpperCase()==='PNG'?'image/png':'image/jpeg'; x=junta([x.subarray(0,1),de(im+'\0'),x.subarray(4)]); } id=V22[id]; }
        else if(ver===4&&(f&2)&&!(f&12)){ x=dessinc(x); f&=~2; if(f&1){ x=x.slice(4); f&=~1; } }
        q.push({id:id,fl:f,d:x});
      }
      return {v:ver===4?4:3,quadros:q,tam:10+tam+((fl&0x10)&&ver===4?10:0)};
    }
    function id3Texto(q){ return texto(q.d[0],q.d.subarray(1)).replace(/\0+$/,'').split('\0').join('; '); }
    function id3Valores(t){
      var v={}, capa=null; if(!t) return {v:v,capa:null};
      t.quadros.forEach(function(q){ if(q.fl&12) return;
        K.forEach(function(k){ if(ID3[k]===q.id&&!v[k]) v[k]=id3Texto(q); });
        if((q.id==='TDRC'||q.id==='TYER')&&!v.date) v.date=id3Texto(q);
        if(q.id==='COMM'){ var f=fimTexto(q.d[0],q.d,4); if(!texto(q.d[0],q.d.subarray(4,f[0])).replace(/\0/g,'')&&!v.comment) v.comment=texto(q.d[0],q.d.subarray(f[1])).replace(/\0+$/,''); }
        if(q.id==='APIC'){ var p=1; while(p<q.d.length&&q.d[p]) p++; var tp=q.d[p+1], g=fimTexto(q.d[0],q.d,p+2), im=q.d.slice(g[1]); if(im.length&&(!capa||tp===3)) capa={mime:mimeDe(im),dados:im}; }
      });
      if(v.genre) v.genre=v.genre.replace(/^\((\d+)\)$|^(\d+)$/,function(m,a,c){ return GEN[+(a||c)]||m; }).replace(/^\(\d+\)(?=.)/,'');
      return {v:v,capa:capa};
    }
    function id3Quadro(ver,id,d,fl){ return junta([de(id),ver===4?psync(d.length):pbe(d.length,4),pbe(fl||0,2),d]); }
    function id3Cod(ver,s){ if(!/[^\x00-\xff]/.test(s)&&!/[\x80-\x9f]/.test(s)) return [0,de(s)]; if(ver===4) return [3,utf(s)]; var a=new Uint8Array(s.length*2+2); a[0]=0xFF; a[1]=0xFE; for(var i=0;i<s.length;i++){ a[2+i*2]=s.charCodeAt(i)&255; a[3+i*2]=s.charCodeAt(i)>>8; } return [1,a]; }
    // ant: valores que estavam no arquivo; só troca o que mudou. capa: undefined = não mexe, null = tira, {mime,dados} = põe
    function id3Grava(t,ant,vs,capa,folga){
      var ver=t?t.v:3, q=t?t.quadros.slice():[], novo=[];
      function tira(f){ q=q.filter(function(x){ return !f(x); }); }
      K.forEach(function(k){ if(vs[k]===undefined||vs[k]===(ant[k]||'')) return; var s=String(vs[k]);
        if(k==='comment'){ tira(function(x){ if(x.id!=='COMM'||x.fl&12) return false; var f=fimTexto(x.d[0],x.d,4); return !texto(x.d[0],x.d.subarray(4,f[0])).replace(/\0/g,''); }); if(s){ var c=id3Cod(ver,s); novo.push({id:'COMM',d:junta([new Uint8Array([c[0]]),de('eng'),c[0]===1?new Uint8Array([0xFF,0xFE,0,0]):new Uint8Array(1),c[1]])}); } return; }
        var id=k==='date'?(ver===4?'TDRC':'TYER'):ID3[k];
        if(k==='date'){ tira(function(x){ return x.id==='TDRC'||x.id==='TYER'||x.id==='TDAT'; }); if(ver===3){ var y=/\d{4}/.exec(s); if(y) s=y[0]; } } else tira(function(x){ return x.id===id; });
        if(s){ var e=id3Cod(ver,s); novo.push({id:id,d:junta([new Uint8Array([e[0]]),e[1]])}); }
      });
      if(capa!==undefined){ tira(function(x){ return x.id==='APIC'; }); if(capa) novo.push({id:'APIC',d:junta([new Uint8Array(1),de(capa.mime+'\0'),new Uint8Array([3,0]),capa.dados])}); }
      q=novo.filter(function(x){ return x.id!=='APIC'&&x.id!=='COMM'; }).concat(q,novo.filter(function(x){ return x.id==='APIC'||x.id==='COMM'; })); if(!q.length) return new Uint8Array(0);
      var corpo=junta(q.map(function(x){ return id3Quadro(ver,x.id,x.d,x.fl); }).concat(folga?[new Uint8Array(folga)]:[]));
      return junta([de('ID3'),new Uint8Array([ver,0,0]),psync(corpo.length),corpo]);
    }
    function id3v1(vs){ var a=new Uint8Array(128); a.set(de('TAG'),0); function p(s,o,n){ s=String(s||''); for(var i=0;i<n&&i<s.length;i++){ var c=s.charCodeAt(i); a[o+i]=c<256?c:63; } } p(vs.title,3,30); p(vs.artist,33,30); p(vs.album,63,30); p((/\d{4}/.exec(vs.date||'')||[''])[0],93,4); p(vs.comment,97,28); a[126]=Math.min(255,parseInt(vs.track,10)||0); var g=GEN.indexOf(vs.genre); a[127]=g<0?255:g; return a; }
    function mp3(b,ext){
      var t=id3Le(b,0), ini=t?t.tam:0, r=id3Valores(t), v1=b.length>=128&&asc(b,b.length-128,3)==='TAG'?b.length-128:0;
      if(v1){ var w=function(o,n){ return new TextDecoder('windows-1252').decode(b.subarray(v1+o,v1+o+n)).replace(/\0[\s\S]*$/,'').trim(); };
        var u={title:w(3,30),artist:w(33,30),album:w(63,30),date:w(93,4),comment:w(97,28),genre:GEN[b[v1+127]]||''}; if(!b[v1+125]&&b[v1+126]) u.track=String(b[v1+126]); K.forEach(function(k){ if(!r.v[k]&&u[k]) r.v[k]=u[k]; }); }
      var tem=t?id3Valores(t).v:{};
      return monta(ext.toUpperCase()+' (ID3)',r.v,function(vs,capa){ var fim=v1?b.subarray(ini,v1):b.subarray(ini), todos={}; K.forEach(function(k){ todos[k]=vs[k]!==undefined?vs[k]:r.v[k]||''; }); return junta([id3Grava(t,tem,todos,capa,2048),fim].concat(v1?[id3v1(todos)]:[])); },r.capa);
    }
    // ── comentários Vorbis (FLAC, OGG, Opus) ──
    var VC={title:'TITLE',artist:'ARTIST',album:'ALBUM',albumartist:'ALBUMARTIST',track:'TRACKNUMBER',disc:'DISCNUMBER',date:'DATE',genre:'GENRE',composer:'COMPOSER',comment:'COMMENT'};
    function vcLe(b,o){ var n=le(b,o,4), vend=b.slice(o+4,o+4+n); o+=4+n; var q=le(b,o,4), l=[]; o+=4; for(var i=0;i<q&&o+4<=b.length;i++){ n=le(b,o,4); l.push(ut8(b.subarray(o+4,o+4+n))); o+=4+n; } return {vend:vend,l:l,fim:o}; }
    function vcValores(c){ var v={}, t={}; c.l.forEach(function(x){ var i=x.indexOf('='), k=x.slice(0,i).toUpperCase(); t[k]=t[k]?t[k]+'; '+x.slice(i+1):x.slice(i+1); }); K.forEach(function(k){ v[k]=t[VC[k]]||''; }); if(!v.comment&&t.DESCRIPTION){ v.comment=t.DESCRIPTION; } if(v.track&&(t.TRACKTOTAL||t.TOTALTRACKS)&&v.track.indexOf('/')<0) v.track+='/'+(t.TRACKTOTAL||t.TOTALTRACKS); if(v.disc&&(t.DISCTOTAL||t.TOTALDISCS)&&v.disc.indexOf('/')<0) v.disc+='/'+(t.DISCTOTAL||t.TOTALDISCS); return v; }
    function vcGrava(c,ant,vs,extra){
      var l=c.l.slice(); function tira(n){ l=l.filter(function(x){ return n.indexOf(x.slice(0,x.indexOf('=')).toUpperCase())<0; }); }
      K.forEach(function(k){ if(vs[k]===undefined||vs[k]===ant[k]) return; var s=String(vs[k]);
        if(k==='track'||k==='disc'){ var T=k==='track'?['TRACKTOTAL','TOTALTRACKS']:['DISCTOTAL','TOTALDISCS'], m=/^\s*(\d+)\s*\/\s*(\d+)\s*$/.exec(s); tira([VC[k]].concat(T)); if(m){ l.push(VC[k]+'='+m[1],T[0]+'='+m[2]); return; } } else tira(k==='comment'?['COMMENT','DESCRIPTION']:[VC[k]]);
        if(s) l.push(VC[k]+'='+s); });
      if(extra) l=extra(l);
      return junta([ple(c.vend.length,4),c.vend,ple(l.length,4)].concat(l.reduce(function(a,x){ var u=utf(x); a.push(ple(u.length,4),u); return a; },[])));
    }
    function pic(capa){ var m=de(capa.mime); return junta([pbe(3,4),pbe(m.length,4),m,pbe(0,4),pbe(0,4),pbe(0,4),pbe(0,4),pbe(0,4),pbe(capa.dados.length,4),capa.dados]); }
    function picLe(d){ var n=be(d,4,4), o=8+n; n=be(d,o,4); o+=4+n+16; n=be(d,o,4); var im=d.slice(o+4,o+4+n); return im.length?{mime:mimeDe(im),dados:im,tipo:be(d,0,4)}:null; }
    function flac(b){
      var t=id3Le(b,0), o=t?t.tam:0; if(asc(b,o,4)!=='fLaC') return null;
      var p=o+4, bl=[], fim=false; while(!fim&&p+4<=b.length){ fim=!!(b[p]&128); var n=be(b,p+1,3); bl.push({t:b[p]&127,d:b.subarray(p+4,p+4+n)}); p+=4+n; }
      var vc=bl.filter(function(x){ return x.t===4; })[0], c=vc?vcLe(vc.d,0):{vend:de('Chiptune Player'),l:[]}, v=vcValores(c), capa=null;
      bl.forEach(function(x){ if(x.t===6){ var q=picLe(x.d); if(q&&(!capa||q.tipo===3)) capa=q; } });
      return monta('FLAC',v,function(vs,cp){
        var out=[], novoVC={t:4,d:vcGrava(c,v,vs)}, pos=false; bl.forEach(function(x){ if(x.t===1) return; if(x.t===4){ if(!pos) out.push(novoVC); pos=true; return; } if(x.t===6&&cp!==undefined) return; out.push(x); });
        if(!pos) out.splice(1,0,novoVC); if(cp) out.push({t:6,d:pic(cp)}); out.push({t:1,d:new Uint8Array(4096)});
        if(out.some(function(x){ return x.d.length>0xFFFFFF; })) throw new Error(L('capa grande demais','cover too large'));
        return junta([b.subarray(0,o+4)].concat(out.reduce(function(a,x,i){ a.push(new Uint8Array([x.t|(i===out.length-1?128:0)]),pbe(x.d.length,3),x.d); return a; },[]),[b.subarray(p)]));
      },capa);
    }
    // ── OGG: o comentário é o 2º pacote; as páginas do começo são refeitas e as seguintes, renumeradas ──
    var CRC=null;
    function crcOgg(b){ if(!CRC){ CRC=new Uint32Array(256); for(var i=0;i<256;i++){ var r=i<<24; for(var j=0;j<8;j++) r=r&0x80000000?(r<<1)^0x04c11db7:r<<1; CRC[i]=r>>>0; } } var c=0; for(var k=0;k<b.length;k++) c=((c<<8)^CRC[((c>>>24)^b[k])&255])>>>0; return c; }
    function ogg(b){
      var pg=[], p=0; while(p+27<=b.length&&asc(b,p,4)==='OggS'){ var ns=b[p+26], cab=27+ns, n=0; for(var i=0;i<ns;i++) n+=b[p+27+i]; pg.push({o:p,cab:cab,n:n,ser:le(b,p+14,4),seg:b.subarray(p+27,p+27+ns)}); p+=cab+n; }
      if(!pg.length||pg.some(function(x){ return x.ser!==pg[0].ser; })) return null;
      var c0=asc(b,pg[0].o+pg[0].cab,8), opus=c0==='OpusHead', vorb=c0.slice(1,7)==='vorbis', spx=c0==='Speex   '; if(!opus&&!vorb&&!spx) return null;
      // pacotes de cabeçalho: 1 (id) + comentário [+ setup no Vorbis]
      var quer=vorb?3:2, pac=[], cur=[], ult=-1; for(i=0;i<pg.length&&pac.length<quer;i++){ var q=pg[i].o+pg[i].cab; for(var s=0;s<pg[i].seg.length;s++){ cur.push(b.subarray(q,q+pg[i].seg[s])); q+=pg[i].seg[s]; if(pg[i].seg[s]<255){ pac.push(junta(cur)); cur=[]; if(pac.length===quer){ if(s!==pg[i].seg.length-1) return null; ult=i; break; } } } }
      if(ult<0) return null;
      var pre=opus?8:vorb?7:0, c=vcLe(pac[1],pre), v=vcValores(c), capa=null, resto=pac[1].slice(c.fim);
      c.l.forEach(function(x){ if(/^METADATA_BLOCK_PICTURE=/i.test(x)) try{ var q=picLe(de(atob(x.slice(23)))); if(q&&(!capa||q.tipo===3)) capa=q; }catch(e){} });
      return monta(opus?'Opus':vorb?'OGG Vorbis':'Speex',v,function(vs,cp){
        var com=junta([pac[1].subarray(0,pre),vcGrava(c,v,vs,cp===undefined?null:function(l){ l=l.filter(function(x){ return !/^METADATA_BLOCK_PICTURE=/i.test(x); }); if(cp){ var d=pic(cp), t=''; for(var i=0;i<d.length;i+=8190) t+=String.fromCharCode.apply(null,d.subarray(i,i+8190)); l.push('METADATA_BLOCK_PICTURE='+btoa(t)); } return l; }),resto]);
        var ps=[com].concat(pac.slice(2)), seg=[], dados=junta(ps), out=[b.subarray(0,pg[1].o)], num=le(b,pg[0].o+18,4)+1, d=0, cont=false;
        ps.forEach(function(x){ var n=x.length; while(n>=255){ seg.push(255); n-=255; } seg.push(n); });
        for(var i=0;i<seg.length;i+=255){ var sg=seg.slice(i,i+255), n=sg.reduce(function(a,x){ return a+x; },0), fecha=sg.some(function(x){ return x<255; }), pgn=junta([de('OggS'),new Uint8Array([0,cont?1:0]),fecha?new Uint8Array(8):new Uint8Array(8).fill(255),ple(pg[0].ser,4),ple(num++,4),new Uint8Array(4),new Uint8Array([sg.length]),new Uint8Array(sg),dados.subarray(d,d+n)]); d+=n; cont=sg[sg.length-1]===255; pgn.set(ple(crcOgg(pgn),4),22); out.push(pgn); }
        for(i=ult+1;i<pg.length;i++){ var z=b.slice(pg[i].o,pg[i].o+pg[i].cab+pg[i].n); if(le(z,18,4)!==num){ z.set(ple(num,4),18); z.set([0,0,0,0],22); z.set(ple(crcOgg(z),4),22); } num++; out.push(z); }
        out.push(b.subarray(p)); return junta(out);
      },capa);
    }
    // ── M4A/MP4: moov/udta/meta/ilst ──
    var MP={title:'\xa9nam',artist:'\xa9ART',album:'\xa9alb',albumartist:'aART',date:'\xa9day',genre:'\xa9gen',composer:'\xa9wrt',comment:'\xa9cmt'};
    function atomos(b,o,f){ var l=[]; while(o+8<=f){ var n=be(b,o,4), c=8; if(n===1){ n=be(b,o+8,8); c=16; } else if(n===0) n=f-o; if(n<c||o+n>f) break; l.push({t:asc(b,o+4,4),o:o,c:c,n:n}); o+=n; } return l; }
    function acha(l,t){ return l.filter(function(x){ return x.t===t; })[0]; }
    function atomo(t,d){ return junta([pbe(d.length+8,4),de(t),d]); }
    function m4a(b){
      var raiz=atomos(b,0,b.length), moov=acha(raiz,'moov'); if(!moov||!acha(raiz,'ftyp')) return null;
      function filhos(a,x){ return a?atomos(b,a.o+a.c+(x||0),a.o+a.n):[]; }
      var mf=filhos(moov), udta=acha(mf,'udta'), uf=filhos(udta), meta=acha(uf,'meta'), qt=meta&&asc(b,meta.o+meta.c+4,4)==='hdlr', me=filhos(meta,qt?0:4), ilst=acha(me,'ilst'), it=filhos(ilst), v={}, capa=null;
      function dado(a){ var d=acha(filhos(a),'data'); return d?b.subarray(d.o+d.c+8,d.o+d.n):new Uint8Array(0); }
      it.forEach(function(a){ K.forEach(function(k){ if(MP[k]===a.t) v[k]=ut8(dado(a)); }); var d;
        if(a.t==='trkn'||a.t==='disk'){ d=dado(a); var n=be(d,2,2), m=be(d,4,2); if(n) v[a.t==='disk'?'disc':'track']=n+(m?'/'+m:''); }
        if(a.t==='gnre'&&!v.genre){ d=dado(a); v.genre=GEN[be(d,0,2)-1]||''; }
        if(a.t==='covr'){ d=dado(a).slice(); if(d.length) capa={mime:mimeDe(d),dados:d}; } });
      if(acha(raiz,'moof')){ var r=monta('MP4',v,null,capa); r.campos.forEach(function(c){ c.edit=false; }); return r; }
      return monta('M4A (iTunes)',v,function(vs,cp){
        var l=it.map(function(a){ return {t:a.t,d:b.subarray(a.o,a.o+a.n)}; });
        function poe(t,tipo,d){ l=l.filter(function(x){ return x.t!==t; }); if(d) l.push({t:t,d:atomo(t,atomo('data',junta([pbe(tipo,4),new Uint8Array(4),d])))}); }
        K.forEach(function(k){ if(vs[k]===undefined||vs[k]===(v[k]||'')) return; var s=String(vs[k]);
          if(k==='track'||k==='disc'){ var m=/(\d+)(?:\s*\/\s*(\d+))?/.exec(s); poe(k==='disc'?'disk':'trkn',0,m?junta([new Uint8Array(2),pbe(+m[1],2),pbe(+m[2]||0,2),new Uint8Array(k==='disc'?0:2)]):null); return; }
          if(k==='genre') poe('gnre',0,null); poe(MP[k],1,s?utf(s):null); });
        if(cp!==undefined) poe('covr',cp&&cp.mime==='image/png'?14:13,cp?cp.dados:null);
        var novo=atomo('ilst',junta(l.map(function(x){ return x.d; }))), corta=function(ls,t){ return ls.filter(function(x){ return x.t!==t&&x.t!=='free'; }).map(function(a){ return b.subarray(a.o,a.o+a.n); }); };
        var mt=meta?atomo('meta',junta([b.subarray(meta.o+meta.c,meta.o+meta.c+(qt?0:4))].concat(corta(me,'ilst'),[novo]))):atomo('meta',junta([new Uint8Array(4),atomo('hdlr',junta([new Uint8Array(8),de('mdirappl'),new Uint8Array(9)])),novo]));
        var ud=atomo('udta',junta(corta(uf,'meta').concat([mt]))), mv=atomo('moov',junta(mf.filter(function(x){ return x.t!=='udta'; }).map(function(a){ return b.subarray(a.o,a.o+a.n); }).concat([ud]))), dif=mv.length-moov.n;
        // o som andou de lugar: as tabelas com a posição de cada pedaço acompanham
        (function anda(o,f){ atomos(mv,o,f).forEach(function(a){ if(/^(trak|mdia|minf|stbl)$/.test(a.t)) return anda(a.o+a.c,a.o+a.n); if(a.t!=='stco'&&a.t!=='co64') return; var w=a.t==='stco'?4:8, p=a.o+a.c+4, n=be(mv,p,4); for(var i=0;i<n;i++){ var x=be(mv,p+4+i*w,w); if(x>moov.o) mv.set(pbe(x+dif,w),p+4+i*w); } }); })(8,mv.length);
        return junta([b.subarray(0,moov.o),mv,b.subarray(moov.o+moov.n)]);
      },capa);
    }
    // ── WAV e AIFF ──
    var INF={title:'INAM',artist:'IART',album:'IPRD',track:'ITRK',date:'ICRD',genre:'IGNR',composer:'IMUS',comment:'ICMT'};
    function riff(b,aiff){
      var num=aiff?be:le, pnum=aiff?pbe:ple, l=[], p=12, fimR=Math.min(b.length,8+num(b,4,4)); while(p+8<=fimR){ var n=num(b,p+4,4); l.push({t:asc(b,p,4),d:b.subarray(p+8,Math.min(b.length,p+8+n)),n:n}); p+=8+n+(n&1); }
      var ic=l.filter(function(x){ return /^id3 $/i.test(x.t); })[0], t=ic?id3Le(ic.d,0):null, r=id3Valores(t), v=r.v, inf=l.filter(function(x){ return x.t==='LIST'&&asc(x.d,0,4)==='INFO'; })[0], it=[];
      if(inf) for(var q=4;q+8<=inf.d.length;){ var m=le(inf.d,q+4,4), d=inf.d.subarray(q+8,q+8+m); it.push({t:asc(inf.d,q,4),d:d}); q+=8+m+(m&1); }
      it.forEach(function(x){ K.forEach(function(k){ if(INF[k]===x.t&&!v[k]){ var z=x.d.subarray(0,x.d.indexOf(0)<0?x.d.length:x.d.indexOf(0)); try{ v[k]=new TextDecoder('utf-8',{fatal:true}).decode(z); }catch(e){ v[k]=new TextDecoder('windows-1252').decode(z); } } }); });
      var tem=t?id3Valores(t).v:{};
      return monta(aiff?'AIFF (ID3)':'WAV (ID3 + INFO)',v,function(vs,cp){
        var todos={}; K.forEach(function(k){ todos[k]=vs[k]!==undefined?String(vs[k]):v[k]||''; });
        var out=l.filter(function(x){ return x!==ic&&x!==inf; }), id=id3Grava(t,tem,todos,cp,0);
        if(!aiff){ var is=it.filter(function(x){ return !K.some(function(k){ return INF[k]===x.t; }); }); K.forEach(function(k){ if(INF[k]&&todos[k]) is.push({t:INF[k],d:junta([/[^\x00-\xff]|[\x80-\x9f]/.test(todos[k])?utf(todos[k]):de(todos[k]),new Uint8Array(1)])}); });
          if(is.length) out.push({t:'LIST',d:junta([de('INFO')].concat(is.reduce(function(a,x){ a.push(de(x.t),ple(x.d.length,4),x.d,new Uint8Array(x.d.length&1)); return a; },[])))}); }
        if(id.length) out.push({t:aiff?'ID3 ':'id3 ',d:id});
        var corpo=junta(out.reduce(function(a,x){ a.push(de(x.t),pnum(x.d.length,4),x.d,new Uint8Array(x.d.length&1)); return a; },[]));
        return junta([b.subarray(0,4),pnum(corpo.length+4,4),b.subarray(8,12),corpo]);
      },r.capa);
    }
    // ── APEv2 (Monkey's Audio, WavPack, Musepack, OptimFROG, TAK, TTA) no fim do arquivo ──
    var AP={title:'Title',artist:'Artist',album:'Album',albumartist:'Album Artist',track:'Track',disc:'Disc',date:'Year',genre:'Genre',composer:'Composer',comment:'Comment'};
    function apev2(b,ext){
      var fim=b.length, v1=null; if(fim>=128&&asc(b,fim-128,3)==='TAG'){ v1=b.subarray(fim-128); fim-=128; }
      var it=[], ini=fim, v={}, capa=null; if(fim>=32&&asc(b,fim-32,8)==='APETAGEX'){ var n=le(b,fim-20,4), q=le(b,fim-16,4), fl=le(b,fim-12,4); ini=fim-n; for(var p=ini;q>0&&p+8<fim-32;q--){ var m=le(b,p,4), f=le(b,p+4,4), e=p+8; while(b[e]) e++; it.push({k:asc(b,p+8,e-p-8),f:f,d:b.subarray(e+1,e+1+m)}); p=e+1+m; } if(fl>=0x80000000) ini-=32; }
      it.forEach(function(x){ K.forEach(function(k){ if(AP[k].toLowerCase()===x.k.toLowerCase()) v[k]=ut8(x.d).split('\0').join('; '); }); if(/^cover art \(front\)$/i.test(x.k)){ var z=x.d.indexOf(0), im=x.d.slice(z+1); if(im.length) capa={mime:mimeDe(im),dados:im}; } });
      return monta(ext.toUpperCase()+' (APEv2)',v,function(vs,cp){
        var l=it.slice(); function poe(k,f,d){ l=l.filter(function(x){ return x.k.toLowerCase()!==k.toLowerCase(); }); if(d) l.push({k:k,f:f,d:d}); }
        K.forEach(function(k){ if(vs[k]===undefined||vs[k]===(v[k]||'')) return; poe(AP[k],0,vs[k]?utf(vs[k]):null); });
        if(cp!==undefined) poe('Cover Art (Front)',2,cp?junta([de('cover.'+(cp.mime==='image/png'?'png':'jpg')+'\0'),cp.dados]):null);
        if(!l.length) return junta([b.subarray(0,ini)].concat(v1?[v1]:[]));
        var corpo=junta(l.reduce(function(a,x){ a.push(ple(x.d.length,4),ple(x.f,4),de(x.k+'\0'),x.d); return a; },[])), r=function(cab){ return junta([de('APETAGEX'),ple(2000,4),ple(corpo.length+32,4),ple(l.length,4),ple(cab?0xA0000000:0x80000000,4),new Uint8Array(8)]); };
        return junta([b.subarray(0,ini),r(true),corpo,r(false)].concat(v1?[v1]:[]));
      },capa);
    }
    // ── WMA/ASF ──
    var WM={album:'WM/AlbumTitle',albumartist:'WM/AlbumArtist',track:'WM/TrackNumber',disc:'WM/PartOfSet',date:'WM/Year',genre:'WM/Genre',composer:'WM/Composer'};
    function hexg(b,o){ var s=''; for(var i=0;i<16;i++) s+=('0'+b[o+i].toString(16)).slice(-2); return s; }
    function u16(s){ var a=new Uint8Array(s.length*2+2); for(var i=0;i<s.length;i++){ a[i*2]=s.charCodeAt(i)&255; a[i*2+1]=s.charCodeAt(i)>>8; } return a; }
    function d16(b){ return new TextDecoder('utf-16le').decode(b.subarray(0,b.length&~1)).replace(/\0[\s\S]*$/,''); }
    // (alguns programas repetem título, autor e descrição na lista estendida: ela perde os três ao gravar)
    function asf(b){
      if(hexg(b,0)!=='3026b2758e66cf11a6d900aa0062ce6c') return null;
      var hn=le(b,16,8), ob=[], p=30, CD='3326b2758e66cf11a6d900aa0062ce6c', EX='40a4d0d207e3d21197f000a0c95ea850', FP='a1dcab8c47a9cf118ee400c00c205365', v={}, cd=null, ex=[]; while(p+24<=hn){ var n=le(b,p+16,8); if(n<24) return null; ob.push({g:hexg(b,p),d:b.subarray(p,p+n)}); p+=n; }
      ob.forEach(function(x){ if(x.g===CD){ var L5=[0,2,4,6,8].map(function(i){ return le(x.d,24+i,2); }), o=34; cd=L5.map(function(n){ var r=d16(x.d.subarray(o,o+n)); o+=n; return r; }); v.title=cd[0]; v.artist=cd[1]; v.comment=cd[3]; }
        if(x.g===EX){ var q=le(x.d,24,2), o2=26; for(;q>0;q--){ var a=le(x.d,o2,2), nm=d16(x.d.subarray(o2+2,o2+2+a)); o2+=2+a; var t=le(x.d,o2,2), m=le(x.d,o2+2,2); ex.push({n:nm,t:t,d:x.d.subarray(o2+4,o2+4+m)}); o2+=4+m; } } });
      ex.forEach(function(x){ K.forEach(function(k){ if(WM[k]===x.n&&!v[k]) v[k]=x.t===0?d16(x.d):String(le(x.d,0,Math.min(4,x.d.length))); }); });
      return monta('WMA',v,function(vs){
        var c=(cd||['','','','','']).slice(), e=ex.filter(function(x){ return !/^(WM\/)?(title|author|description)$/i.test(x.n); }); function nv(k){ return vs[k]!==undefined?String(vs[k]):v[k]||''; } c[0]=nv('title'); c[1]=nv('artist'); c[3]=nv('comment');
        Object.keys(WM).forEach(function(k){ if(vs[k]===undefined||vs[k]===(v[k]||'')) return; e=e.filter(function(x){ return x.n!==WM[k]; }); if(vs[k]) e.push({n:WM[k],t:0,d:u16(String(vs[k]))}); });
        function obj(g,d){ var gb=new Uint8Array(16); for(var i=0;i<16;i++) gb[i]=parseInt(g.substr(i*2,2),16); return junta([gb,ple(d.length+24,8),d]); }
        var cs=c.map(function(s){ return s?u16(s):new Uint8Array(0); }), l=ob.filter(function(x){ return x.g!==CD&&x.g!==EX; }).map(function(x){ return x.d.slice(); });
        l.push(obj(CD,junta(cs.map(function(x){ return ple(x.length,2); }).concat(cs)))); if(e.length) l.push(obj(EX,junta([ple(e.length,2)].concat(e.reduce(function(a,x){ var n=u16(x.n); a.push(ple(n.length,2),n,ple(x.t,2),ple(x.d.length,2),x.d); return a; },[])))));
        var corpo=junta(l), cab=junta([b.subarray(0,16),ple(corpo.length+30,8),ple(l.length,4),b.subarray(28,30)]), tot=cab.length+corpo.length+b.length-hn;
        l.reduce(function(o,x){ if(hexg(x,0)===FP) corpo.set(ple(tot,8),o+40); return o+x.length; },0);
        return junta([cab,corpo,b.subarray(hn)]);
      },null,false);
    }
    function dsf(b){
      var o=le(b,20,8), t=o?id3Le(b,o):null, r=id3Valores(t), fim=o||b.length;
      return monta('DSF (ID3)',r.v,function(vs,cp){ var id=id3Grava(t,r.v,vs,cp,0), n=junta([b.subarray(0,fim),id]); n.set(ple(n.length,8),12); n.set(ple(id.length?fim:0,8),20); return n; },r.capa);
    }
    return {le:function(b,ext){
      var m=asc(b,0,4), t=m.slice(0,3)==='ID3'?id3Le(b,0):null, m2=t?asc(b,t.tam,4):m;
      if(m2==='fLaC') return flac(b);
      if(m==='OggS') return ogg(b);
      if(asc(b,4,4)==='ftyp') return m4a(b);
      if(m==='RIFF'&&asc(b,8,4)==='WAVE') return riff(b,false);
      if(m==='FORM'&&/^AIF[FC]$/.test(asc(b,8,4))) return riff(b,true);
      if(m==='DSD ') return dsf(b);
      if(m==='MAC '||m==='wvpk'||m==='MP+\x07'||m==='MPCK'||m==='tBaK'||m==='OFR '||m2==='TTA1'||m2==='MPCK') return apev2(b,ext);
      if(b[0]===0x30&&b[1]===0x26) return asf(b);
      if(t||/^(mp3|mp2|mpga|aac|adts)$/.test(ext)) return mp3(b,/^(mp3|mp2|mpga|aac|adts)$/.test(ext)?ext:'mp3');
      return null;
    }};
  })();
  // ── Tags do arquivo (o gadget do computador, o do celular e o editor de tags usam este arquivo) ──
  // Lê as informações guardadas dentro do arquivo de cada formato, mostra todas e deixa editar as que o formato
  // guarda em texto; "Baixar com as tags" grava um arquivo novo (o original não muda).
  //   VGM/VGZ  GD3: música, jogo, sistema e autor (inglês e japonês), data, quem fez o rip, notas
  //   SPC      ID666: música, jogo, artista, quem fez o dump, comentário, data, duração e fade
  //   PSF, PSF2, MINIPSF, GSF, USF, 2SF, SSF, DSF, SNSF, QSF...  o bloco [TAG] (chave=valor)
  //   SID      nome, autor, lançamento     NSF  nome, artista, copyright    GBS  título, autor, copyright
  //   NSFe, S98 e SAP: jogo, artista, copyright...   AY e MDX: só leitura   MOD/S3M/XM/IT: o nome da música
  //   Áudio gravado (MP3, FLAC, OGG, M4A, WAV, WMA...): rgTagsAudio, lá em cima. Qualquer outro formato dá para baixar como está
  // cfg: {loops: endereço do loops.json, subs: do subfaixas.json} — as durações e o loop que o player já achou
  function rgTagsMake(cfg){
    var T={el:null,cur:null};
    cfg=cfg||{};
    T.editor=function(itens){ rgTagsEditor(cfg.base,itens); };
    var jsons={};
    function json(u){ if(!u) return Promise.resolve(null); if(!jsons[u]) jsons[u]=fetch(u,{cache:'no-cache'}).then(function(r){ return r.ok?r.json():null; }).catch(function(){ return null; }); return jsons[u]; }
    function u8s(b,o,n){ var s=''; for(var i=0;i<n&&o+i<b.length;i++){ var c=b[o+i]; if(!c) break; s+=String.fromCharCode(c); } return lat(s); }
    function lat(s){ try{ var a=new Uint8Array(s.length); for(var i=0;i<s.length;i++) a[i]=s.charCodeAt(i)&255; return new TextDecoder('windows-1252').decode(a); }catch(e){ return s; } }
    function sjis(b){ try{ return new TextDecoder('shift_jis').decode(b); }catch(e){ return ''; } }
    function enc(s,n){ var a=new Uint8Array(n); s=String(s||''); for(var i=0;i<s.length&&i<n;i++){ var c=s.charCodeAt(i); a[i]=c<256?c:63; } return a; }
    function u32(b,o){ return (b[o]|b[o+1]<<8|b[o+2]<<16|b[o+3]<<24)>>>0; }
    function p32(b,o,v){ b[o]=v&255; b[o+1]=v>>>8&255; b[o+2]=v>>>16&255; b[o+3]=v>>>24&255; }
    function gunzip(b){ return new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer().then(function(a){ return new Uint8Array(a); }); }
    function gzip(b){ return new Response(new Blob([b]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer().then(function(a){ return new Uint8Array(a); }); }
    function L(pt,en){ return rgT(pt,en); }
    // ── leitores: devolvem {fmt, campos:[{k,label,v,max,edit,multi}], grava(b, valores)->Uint8Array|Promise} ──
    function vgm(b,gz){
      var o=u32(b,0x14), at=o?0x14+o:0, f=[], NOMES=[['track',L('M\u00fasica','Track')],['trackj',L('M\u00fasica (japon\u00eas)','Track (Japanese)')],['game',L('Jogo','Game')],['gamej',L('Jogo (japon\u00eas)','Game (Japanese)')],
        ['sys',L('Sistema','System')],['sysj',L('Sistema (japon\u00eas)','System (Japanese)')],['author',L('Autor','Author')],['authorj',L('Autor (japon\u00eas)','Author (Japanese)')],['date',L('Data','Date')],['ripper',L('Rip feito por','Ripped by')],['notes',L('Notas','Notes')]];
      var vals=NOMES.map(function(){ return ''; });
      if(at&&at+12<=b.length&&String.fromCharCode(b[at],b[at+1],b[at+2],b[at+3])==='Gd3 '){
        var p=at+12, i=0, s='';
        while(p+1<b.length&&i<11){ var c=b[p]|b[p+1]<<8; p+=2; if(!c){ vals[i++]=s; s=''; } else s+=String.fromCharCode(c); }
      }
      NOMES.forEach(function(n,i){ f.push({k:n[0],label:n[1],v:vals[i],edit:true,multi:n[0]==='notes'}); });
      var ver=u32(b,8); f.push({k:'_v',label:L('Vers\u00e3o do VGM','VGM version'),v:(ver>>8).toString(16)+'.'+('0'+(ver&255).toString(16)).slice(-2)});
      var tot=u32(b,0x18), lp=u32(b,0x20); f.push({k:'_d',label:L('Dura\u00e7\u00e3o','Length'),v:fmtT(tot/44100)+(lp?L(' (loop de ',' (loop of ')+fmtT(lp/44100)+')':'')});
      return {fmt:gz?'VGZ (GD3)':'VGM (GD3)',campos:f,grava:function(vs){
        var g=[]; NOMES.forEach(function(n){ var s=String(vs[n[0]]||''); for(var i=0;i<s.length;i++){ var c=s.charCodeAt(i); g.push(c&255,c>>8); } g.push(0,0); });
        var fim=at&&u32(b,at+8)?at+12+u32(b,at+8):b.length, corpoFim=at||b.length;
        // o GD3 vai para o lugar do antigo (ou para o fim); o que vinha depois dele é mantido
        var resto=at?b.subarray(fim):new Uint8Array(0), base=b.subarray(0,corpoFim);
        var n=new Uint8Array(base.length+12+g.length+resto.length); n.set(base,0);
        var p=base.length; n.set([71,100,51,32,0,1,0,0],p); p32(n,p+8,g.length); n.set(g,p+12); n.set(resto,p+12+g.length);
        p32(n,0x14,base.length-0x14); p32(n,4,n.length-4);
        return gz?gzip(n):n;
      }};
    }
    function fmtT(s){ s=Math.round(s); return Math.floor(s/60)+':'+('0'+s%60).slice(-2); }
    function spc(b){
      var C=[['song',0x2E,32,L('M\u00fasica','Song')],['game',0x4E,32,L('Jogo','Game')],['dumper',0x6E,16,L('Dump feito por','Dumped by')],['comment',0x7E,32,L('Coment\u00e1rio','Comment')],
        ['date',0x9E,11,L('Data do dump','Dump date')],['secs',0xA9,3,L('Dura\u00e7\u00e3o (s)','Length (s)')],['fade',0xAC,5,L('Fade (ms)','Fade (ms)')],['artist',0xB1,32,L('Artista','Artist')]];
      var f=C.map(function(c){ return {k:c[0],label:c[3],v:u8s(b,c[1],c[2]),max:c[2],edit:true}; });
      return {fmt:'SPC (ID666)',campos:f,grava:function(vs){ var n=b.slice(); n[0x23]=26; C.forEach(function(c){ n.set(enc(vs[c[0]],c[2]),c[1]); }); return n; }};
    }
    function psf(b,ext){
      var at=16+u32(b,4)+u32(b,8), tem=at+5<=b.length&&String.fromCharCode.apply(null,b.subarray(at,at+5))==='[TAG]', t={}, ord=[];
      if(tem){ var txt=new TextDecoder('utf-8').decode(b.subarray(at+5)); txt.split(/\r?\n/).forEach(function(l){ var i=l.indexOf('='); if(i<1) return; var k=l.slice(0,i).trim(), v=l.slice(i+1).trim(); var kl=k.toLowerCase(); if(t[kl]===undefined){ t[kl]=v; ord.push(k); } else t[kl]+='\n'+v; }); }
      var BASE=[['title',L('M\u00fasica','Title')],['artist',L('Artista','Artist')],['game',L('Jogo','Game')],['year',L('Ano','Year')],['genre',L('G\u00eanero','Genre')],['copyright','Copyright'],
        ['comment',L('Coment\u00e1rio','Comment')],['length',L('Dura\u00e7\u00e3o','Length')],['fade','Fade'],['volume',L('Volume','Volume')]];
      var rip=(ext||'psf').replace(/^mini/,'').replace(/lib$/,'')+'by';
      BASE.splice(6,0,[rip,L('Rip feito por','Ripped by')]);
      var f=BASE.map(function(x){ return {k:x[0],label:x[1],v:t[x[0]]||'',edit:true,multi:x[0]==='comment'}; });
      ord.forEach(function(k){ var kl=k.toLowerCase(); if(BASE.some(function(x){ return x[0]===kl; })) return; f.push({k:kl,label:k,v:t[kl],edit:kl.charAt(0)!=='_',extra:true}); });
      return {fmt:(ext||'psf').toUpperCase()+' [TAG]',campos:f,grava:function(vs){
        var linhas=[]; f.forEach(function(c){ if(!c.edit&&c.k.charAt(0)!=='_') return; var v=c.edit?vs[c.k]:c.v; if(v==null||v==='') return; String(v).split('\n').forEach(function(x){ linhas.push((c.label&&c.extra?c.label:c.k)+'='+x); }); });
        if(linhas.some(function(x){ return /[^\x00-\x7f]/.test(x); })&&!linhas.some(function(x){ return /^utf8=/i.test(x); })) linhas.push('utf8=1');   // texto com acento: avisa que \u00e9 UTF-8
        var tx=new TextEncoder().encode('[TAG]'+linhas.join('\n')+'\n'), base=b.subarray(0,Math.min(at,b.length)), n=new Uint8Array(base.length+tx.length); n.set(base,0); n.set(tx,base.length); return n;
      }};
    }
    function sid(b){
      var C=[['name',0x16,L('Nome','Name')],['author',0x36,L('Autor','Author')],['released',0x56,L('Lan\u00e7amento','Released')]];
      var f=C.map(function(c){ return {k:c[0],label:c[2],v:u8s(b,c[1],32),max:32,edit:true}; });
      f.push({k:'_s',label:L('M\u00fasicas','Songs'),v:String(b[0x0E]<<8|b[0x0F])});
      if((b[4]<<8|b[5])>=2){ var fl=b[0x76]<<8|b[0x77], m=(fl>>4)&3; f.push({k:'_m',label:L('Modelo do SID','SID model'),v:['?','6581','8580','6581/8580'][m]}); }
      return {fmt:String.fromCharCode(b[0],b[1],b[2],b[3]),campos:f,grava:function(vs){ var n=b.slice(); C.forEach(function(c){ n.set(enc(vs[c[0]],32),c[1]); }); return n; }};
    }
    function nsf(b){
      var C=[['name',0x0E,L('Nome','Name')],['artist',0x2E,L('Artista','Artist')],['copyright',0x4E,'Copyright']];
      var f=C.map(function(c){ return {k:c[0],label:c[2],v:u8s(b,c[1],32),max:32,edit:true}; });
      f.push({k:'_s',label:L('M\u00fasicas','Songs'),v:String(b[6])});
      var x=b[0x7B], ch=[]; if(x&1) ch.push('VRC6'); if(x&2) ch.push('VRC7'); if(x&4) ch.push('FDS'); if(x&8) ch.push('MMC5'); if(x&16) ch.push('Namco 163'); if(x&32) ch.push('Sunsoft 5B');
      f.push({k:'_x',label:L('Chips extras','Expansion chips'),v:ch.join(', ')||L('nenhum','none')});
      return {fmt:'NSF',campos:f,grava:function(vs){ var n=b.slice(); C.forEach(function(c){ n.set(enc(vs[c[0]],32),c[1]); }); return n; }};
    }
    function gbs(b){
      var C=[['title',0x10,L('T\u00edtulo','Title')],['author',0x30,L('Autor','Author')],['copyright',0x50,'Copyright']];
      var f=C.map(function(c){ return {k:c[0],label:c[2],v:u8s(b,c[1],32),max:32,edit:true}; });
      f.push({k:'_s',label:L('M\u00fasicas','Songs'),v:String(b[4])});
      return {fmt:'GBS',campos:f,grava:function(vs){ var n=b.slice(); C.forEach(function(c){ n.set(enc(vs[c[0]],32),c[1]); }); return n; }};
    }
    function nsfe(b){
      var f=[], p=4, rotulos=[];
      while(p+8<=b.length){ var n=u32(b,p), id=String.fromCharCode(b[p+4],b[p+5],b[p+6],b[p+7]), d=b.subarray(p+8,p+8+n);
        if(id==='auth'){ var s=[],cur=''; for(var i=0;i<d.length;i++){ if(!d[i]){ s.push(lat(cur)); cur=''; } else cur+=String.fromCharCode(d[i]); }
          [L('Jogo','Game'),L('Artista','Artist'),'Copyright',L('Rip feito por','Ripped by')].forEach(function(l,i){ f.push({k:'a'+i,label:l,v:s[i]||'',edit:true}); }); }
        if(id==='tlbl'){ var c2=''; for(var j=0;j<d.length;j++){ if(!d[j]){ rotulos.push(lat(c2)); c2=''; } else c2+=String.fromCharCode(d[j]); } }
        if(id==='NEND') break; p+=8+n; }
      if(rotulos.length) f.push({k:'_t',label:L('Faixas','Tracks'),v:rotulos.map(function(r,i){ return (i+1)+'. '+r; }).join('\n'),multi:true});
      if(!f.length) [L('Jogo','Game'),L('Artista','Artist'),'Copyright',L('Rip feito por','Ripped by')].forEach(function(l,i){ f.push({k:'a'+i,label:l,v:'',edit:true}); });
      return {fmt:'NSFe',campos:f,grava:function(vs){
        var out=[b.subarray(0,4)], p=4, pos=false, au=chunk('auth',junta([0,1,2,3].map(function(i){ return junta([enc(vs['a'+i],String(vs['a'+i]||'').length),new Uint8Array(1)]); })));
        while(p+8<=b.length){ var n=u32(b,p), id=String.fromCharCode(b[p+4],b[p+5],b[p+6],b[p+7]); if(id==='auth'){ if(!pos) out.push(au); pos=true; } else { if(id==='NEND'&&!pos){ out.push(au); pos=true; } out.push(b.subarray(p,p+8+n)); } p+=8+n; if(id==='NEND') break; }
        out.push(b.subarray(p)); return junta(out);
      }};
    }
    function modulo(b,ext){
      var f=[], nome='', off=0, n=0, amostras=[];
      if(ext==='xm'){ off=17; n=20; nome=u8s(b,17,20); }
      else if(ext==='it'){ off=4; n=26; nome=u8s(b,4,26); var ins=b[0x22]|b[0x23]<<8, ord=b[0x20]|b[0x21]<<8, smp=b[0x24]|b[0x25]<<8; for(var i=0;i<smp&&i<99;i++){ var po=u32(b,0xC0+ord+ins*4+i*4); amostras.push(u8s(b,po+0x14,26)); } }
      else if(ext==='s3m'){ off=0; n=28; nome=u8s(b,0,28); }
      else { off=0; n=20; nome=u8s(b,0,20); for(var k=0;k<31;k++) amostras.push(u8s(b,20+k*30,22)); }
      f.push({k:'name',label:L('Nome da m\u00fasica','Song name'),v:nome,max:n,edit:true});
      var txt=amostras.filter(function(s){ return s.trim(); }).join('\n');
      if(txt) f.push({k:'_a',label:L('Textos das amostras (muitos autores deixam recados aqui)','Sample texts (many authors leave messages here)'),v:txt,multi:true});
      return {fmt:ext.toUpperCase(),campos:f,grava:function(vs){ var c=b.slice(); c.set(enc(vs.name,n),off); return c; }};
    }
    function mdx(b){
      var e=0; while(e<b.length&&!(b[e]===0x0D&&b[e+1]===0x0A)) e++;
      var t=sjis(b.subarray(0,e)), p=e+3, q=p; while(q<b.length&&b[q]) q++;
      return {fmt:'MDX',campos:[{k:'_t',label:L('T\u00edtulo','Title'),v:t},{k:'_p',label:L('Arquivo de sons (PDX)','Sample file (PDX)'),v:String.fromCharCode.apply(null,b.subarray(p,q))||L('nenhum','none')}]};
    }
    function s98(b){
      var at=u32(b,0x10), f=[], C=[['title',L('T\u00edtulo','Title')],['artist',L('Artista','Artist')],['game',L('Jogo','Game')],['year',L('Ano','Year')],['genre',L('G\u00eanero','Genre')],['comment',L('Coment\u00e1rio','Comment')],['copyright','Copyright'],['s98by',L('Rip feito por','Ripped by')],['system',L('Sistema','System')]], t={};
      var v3=b[3]===0x33;
      if(at&&at<b.length){ var raw=b.subarray(at); if(String.fromCharCode(raw[0],raw[1],raw[2],raw[3],raw[4])==='[S98]'){ var bom=raw[5]===0xEF; var tx=bom?new TextDecoder('utf-8').decode(raw.subarray(8)):sjis(raw.subarray(5));
        tx.split('\n').forEach(function(l){ var i=l.indexOf('='); if(i>0) t[l.slice(0,i).trim().toLowerCase()]=l.slice(i+1).replace(/\0.*$/,'').trim(); }); }
        else if(!v3) return {fmt:'S98',campos:[{k:'_t',label:L('T\u00edtulo','Title'),v:sjis(raw.subarray(0,Math.max(0,raw.indexOf(0))))}]}; }
      C.forEach(function(c){ f.push({k:c[0],label:c[1],v:t[c[0]]||'',edit:v3}); });
      Object.keys(t).forEach(function(k){ if(!C.some(function(c){ return c[0]===k; })) f.push({k:k,label:k,v:t[k],edit:v3}); });
      // as etiquetas do S98 v3 ficam no fim do arquivo, em UTF-8 (com a marca que diz isso)
      return {fmt:'S98',campos:f,grava:!v3||(at&&at<b.length&&at<Math.max(u32(b,0x14),u32(b,0x18)))?null:function(vs){
        var base=at&&at<b.length?b.slice(0,at):b.slice(); p32(base,0x10,base.length);
        return junta([base,new Uint8Array([0x5B,0x53,0x39,0x38,0x5D,0xEF,0xBB,0xBF]),utf(f.filter(function(c){ return vs[c.k]; }).map(function(c){ return c.k+'='+String(vs[c.k]).replace(/[\r\n]+/g,' '); }).join('\n')+'\n'),new Uint8Array(1)]);
      }};
    }
    function ay(b){
      var f=[];
      function str(o){ var r=(b[o]<<8|b[o+1]); if(r>=0x8000) r-=0x10000; var a=o+r, s=''; while(a<b.length&&b[a]) s+=String.fromCharCode(b[a++]); return lat(s); }
      if(String.fromCharCode.apply(null,b.subarray(0,8))==='ZXAYEMUL'){ f.push({k:'_a',label:L('Autor','Author'),v:str(12)},{k:'_m',label:L('Informa\u00e7\u00e3o','Info'),v:str(14)}); }
      return {fmt:'AY',campos:f};
    }
    // o SAP só aceita letras sem acento
    function sapTexto(s){ return String(s||'<?>').normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/["`\r\n]/g,"'").replace(/[^ -|]/g,'?'); }
    function sap(b){
      var e=0; while(e+1<b.length&&!(b[e]===0xFF&&b[e+1]===0xFF)) e++;
      var f=[], NOMES={AUTHOR:L('Autor','Author'),NAME:L('Nome','Name'),DATE:L('Data','Date'),SONGS:L('M\u00fasicas','Songs'),TIME:L('Dura\u00e7\u00e3o','Length')};
      String.fromCharCode.apply(null,b.subarray(0,e)).split(/\r\n/).forEach(function(l){ var m=/^(AUTHOR|NAME|DATE|SONGS|TIME) (.*)$/.exec(l); if(m) f.push({k:/^(AUTHOR|NAME|DATE)$/.test(m[1])?m[1]:'_'+f.length,label:NOMES[m[1]],v:lat(m[2].replace(/^"|"$/g,'')),edit:/^(AUTHOR|NAME|DATE)$/.test(m[1])}); });
      ['DATE','NAME','AUTHOR'].forEach(function(k){ if(!f.some(function(x){ return x.k===k; })) f.unshift({k:k,label:NOMES[k],v:'',edit:true}); });
      return {fmt:'SAP',campos:f,grava:function(vs){
        var ls=String.fromCharCode.apply(null,b.subarray(0,e)).split(/\r\n/).filter(function(l){ return l&&l!=='SAP'&&!/^(AUTHOR|NAME|DATE) /.test(l); });
        var h=['SAP'].concat(['AUTHOR','NAME','DATE'].map(function(k){ return k+' "'+sapTexto(vs[k])+'"'; }),ls).join('\r\n')+'\r\n';
        return junta([enc(h,h.length),b.subarray(e)]);
      }};
    }
    // escolhe o leitor pelo conteúdo (e pela extensão quando o conteúdo não diz)
    T.ler=function(buf,nome){
      var b=new Uint8Array(buf), ext=(String(nome).split('.').pop()||'').toLowerCase();
      if(b[0]===0x1F&&b[1]===0x8B) return gunzip(b).then(function(x){ return T.ler2(x,ext,true); });
      return Promise.resolve(T.ler2(b,ext,false));
    };
    T.ler2=function(b,ext,gz){
      var m=String.fromCharCode(b[0],b[1],b[2],b[3]);
      if(m==='Vgm ') return vgm(b,gz);
      if(String.fromCharCode.apply(null,b.subarray(0,27))==='SNES-SPC700 Sound File Data') return spc(b);
      if(m.slice(0,3)==='PSF') return psf(b,ext);
      if(m==='PSID'||m==='RSID') return sid(b);
      if(String.fromCharCode.apply(null,b.subarray(0,5))==='NESM\x1a') return nsf(b);
      if(m==='NSFE') return nsfe(b);
      if(m.slice(0,3)==='GBS') return gbs(b);
      if(m.slice(0,3)==='S98') return s98(b);
      if(m==='ZXAY') return ay(b);
      if(m==='SAP\r') return sap(b);
      if(ext==='mdx') return mdx(b);
      if(ext==='mod'||ext==='xm'||ext==='it'||ext==='s3m') return modulo(b,ext);
      return rgTagsAudio.le(b,ext)||{fmt:ext.toUpperCase(),campos:[]};
    };
    // ── durações: o loop que o player achou (loops.json) e os nomes/durações das faixas (subfaixas.json) ──
    // lista de {sub, label, intro, loop, fim, ms}; rel: o caminho do arquivo no acervo (Chiptunes/...)
    function duracoes(rel){
      if(!rel) return Promise.resolve([]);
      return Promise.all([json(cfg.loops),json(cfg.subs)]).then(function(a){
        var lp=a[0]&&a[0][rel]||{}, i=rel.lastIndexOf('/'), dir=a[1]&&a[1][rel.slice(0,i)], sb=dir&&dir[rel.slice(i+1)]||[], out={};
        Object.keys(lp).forEach(function(k){ var v=lp[k]; out[k]={sub:+k,intro:v.length>1?v[0]:null,loop:v.length>1?v[1]:null,fim:v.length===1?v[0]:null}; });
        sb.forEach(function(x){ var k=String(x[0]); out[k]=out[k]||{sub:x[0]}; out[k].label=x[1]; if(x[2]&&out[k].loop==null&&out[k].fim==null) out[k].ms=x[2]; });
        return Object.keys(out).map(function(k){ return out[k]; }).sort(function(x,y){ return x.sub-y.sub; });
      });
    }
    // duração total (ms) e fade (ms) de uma faixa: introdução + N voltas + fade, ou até o fim (sem fade)
    function total(d,voltas,fade){
      if(d.loop) return {ms:Math.round(d.intro+d.loop*voltas),fade:fade};
      if(d.fim) return {ms:d.fim,fade:0};
      if(d.ms) return {ms:d.ms,fade:fade};
      return {ms:-1,fade:0};
    }
    function mmss(ms){ ms=Math.max(0,Math.round(ms)); var m=Math.floor(ms/60000), s2=(ms%60000)/1000; return m+':'+(s2<10?'0':'')+s2.toFixed(3); }
    function utf(s){ return new TextEncoder().encode(String(s||'')); }
    function chunk(id,dados){ var c=new Uint8Array(8+dados.length); p32(c,0,dados.length); for(var i=0;i<4;i++) c[4+i]=id.charCodeAt(i); c.set(dados,8); return c; }
    function junta(lista){ var n=0; lista.forEach(function(x){ n+=x.length; }); var o=new Uint8Array(n), p=0; lista.forEach(function(x){ o.set(x,p); p+=x.length; }); return o; }
    function i32s(arr){ var o=new Uint8Array(arr.length*4); arr.forEach(function(v,i){ p32(o,i*4,v<0?0xFFFFFFFF:v); }); return o; }
    function strs(arr){ return junta(arr.map(function(x){ return junta([utf(x),new Uint8Array(1)]); })); }
    // tabelas time/fade/tlbl das n faixas (base: número da 1ª faixa no mapa)
    function tempos(durs,n,base,voltas,fade){
      var tm=[],fd=[],lb=[],tem=false;
      for(var i=0;i<n;i++){ var d=null; durs.forEach(function(x){ if(x.sub===i+base) d=x; }); var t=d?total(d,voltas,fade):{ms:-1,fade:0}; tm.push(t.ms); fd.push(t.ms<0?-1:t.fade); lb.push(d&&d.label||''); if(d&&d.label) tem=true; }
      return {tm:tm,fd:fd,lb:tem?lb:null};
    }
    // NSF → NSFe: o mesmo programa de música, com nomes, durações e fade de cada faixa
    function nsfParaNsfe(b,vs,durs,voltas,fade){
      var n=b[6], hd=new Uint8Array(10);
      hd.set(b.subarray(8,14),0); hd[6]=b[0x7A]&3; hd[7]=b[0x7B]; hd[8]=n; hd[9]=Math.max(0,b[7]-1);
      var ch=[new Uint8Array([78,83,70,69]),chunk('INFO',hd)];
      var bank=b.subarray(0x70,0x78); if(bank.some(function(x){ return x; })) ch.push(chunk('BANK',bank.slice()));
      var nt=b[0x6E]|b[0x6F]<<8, pal=b[0x78]|b[0x79]<<8;
      if((nt&&nt!==16639&&nt!==16666)||(pal&&pal!==19997)){ var r=new Uint8Array(4); r[0]=nt&255; r[1]=nt>>8; r[2]=pal&255; r[3]=pal>>8; ch.push(chunk('RATE',r)); }
      ch.push(chunk('DATA',b.subarray(0x80)));
      ch.push(chunk('auth',strs([vs.name,vs.artist,vs.copyright,''])));
      var t=tempos(durs,n,0,voltas,fade); ch.push(chunk('time',i32s(t.tm)),chunk('fade',i32s(t.fd))); if(t.lb) ch.push(chunk('tlbl',strs(t.lb)));
      ch.push(chunk('NEND',new Uint8Array(0)));
      return junta(ch);
    }
    function nsfeComTempos(b,durs,voltas,fade){
      var p=4, out=[b.subarray(0,4)], n=0, temLb=false;
      while(p+8<=b.length){ var len=u32(b,p), id=String.fromCharCode(b[p+4],b[p+5],b[p+6],b[p+7]);
        if(id==='INFO') n=b[p+8+8]||1;
        if(id==='NEND') break;
        if(id==='tlbl') temLb=true;
        if(id!=='time'&&id!=='fade') out.push(b.subarray(p,p+8+len));
        p+=8+len; }
      var t=tempos(durs,n,0,voltas,fade); out.push(chunk('time',i32s(t.tm)),chunk('fade',i32s(t.fd))); if(t.lb&&!temLb) out.push(chunk('tlbl',strs(t.lb)));
      out.push(chunk('NEND',new Uint8Array(0)));
      return junta(out);
    }
    // SAP: as linhas TIME do cabeçalho (com LOOP quando a música repete)
    function sapComTempos(b,durs,voltas,fade){
      var e=0; while(e+1<b.length&&!(b[e]===0xFF&&b[e+1]===0xFF)) e++;
      var txt=String.fromCharCode.apply(null,b.subarray(0,e)), ls=txt.split(/\r\n/).filter(function(l){ return l&&!/^TIME /.test(l); });
      var m=/^SONGS (\d+)/m.exec(txt), n=m?+m[1]:1;
      for(var i=0;i<n;i++){ var d=null; durs.forEach(function(x){ if(x.sub===i) d=x; }); var t=d?total(d,voltas,fade):null;
        if(t&&t.ms>0){ var mm=Math.floor(t.ms/60000), ss=(t.ms%60000)/1000; ls.push('TIME '+(mm<10?'0':'')+mm+':'+(ss<10?'0':'')+ss.toFixed(2)+(d.loop?' LOOP':'')); } else ls.push('TIME 05:00.00'); }
      return junta([utf(ls.join('\r\n')+'\r\n'),b.subarray(e)]);
    }
    // .m3u (o formato estendido do NEZplug e do Game Music Emu): arquivo::TIPO,faixa,nome,duração,,fade
    function m3u(nome,tipo,durs,voltas,fade){
      var ls=['# '+nome+' \u2014 Registro Gamer: dura\u00e7\u00f5es pelo loop detectado'];
      durs.forEach(function(d){ var t=total(d,voltas,fade), num=tipo==='KSS'?d.sub:d.sub+1;
        ls.push(nome+'::'+tipo+','+num+','+String(d.label||'').replace(/,/g,'\\,')+','+(t.ms>0?mmss(t.ms).replace(/\.\d+$/,''):'')+',,'+(t.fade?Math.round(t.fade/1000):'')); });
      return utf(ls.join('\r\n')+'\r\n');
    }

    // ── painel ──
    var css='.rgtg{position:fixed;left:50%;top:50%;transform:translate(-50%,-50%);width:min(560px,calc(100vw - 16px));max-height:calc(100vh - 24px);overflow:auto;z-index:100006;background:#050c05;border:1px solid #1f4a1f;border-radius:8px;box-shadow:0 10px 40px rgba(0,0,0,.8);font-family:"Share Tech Mono",monospace;color:#8fbf8f;padding:12px 14px}'+
      '.rgtg *{box-sizing:border-box}.rgtg-top{display:flex;align-items:center;gap:8px;margin-bottom:8px}.rgtg-tt{font-size:11px;letter-spacing:2px;color:#39ff14;flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}'+
      '.rgtg-fmt{font-size:9px;letter-spacing:1px;color:#2a6a2a;border:1px solid #1a3a1a;border-radius:3px;padding:2px 6px}'+
      '.rgtg button{font-family:inherit;font-size:10px;letter-spacing:1px;padding:6px 10px;background:transparent;border:1px solid #1a3a1a;border-radius:3px;color:#4a8a4a;cursor:pointer}.rgtg button:hover{border-color:#2a6a2a;color:#8fdc8f}'+
      '.rgtg button.ok{border-color:#39ff14;color:#39ff14;background:rgba(57,255,20,.08)}.rgtg button:disabled{opacity:.35;cursor:default}'+
      '.rgtg label{display:block;font-size:9px;letter-spacing:1px;color:#3a7a3a;margin:8px 0 3px;text-transform:uppercase}'+
      '.rgtg input,.rgtg textarea{width:100%;font-family:inherit;font-size:12px;background:#081208;color:#b8f0b8;border:1px solid #1a3a1a;border-radius:3px;padding:6px 8px}'+
      '.rgtg textarea{min-height:60px;resize:vertical}.rgtg input:focus,.rgtg textarea:focus{outline:none;border-color:#39ff14}'+
      '.rgtg .ro{font-size:12px;color:#8fbf8f;white-space:pre-wrap;word-break:break-word;padding:2px 0;max-height:180px;overflow:auto}'+
      '.rgtg-pe{display:flex;gap:8px;justify-content:flex-end;margin-top:12px;flex-wrap:wrap}.rgtg-msg{font-size:10px;color:#2a6a2a;margin-top:8px}'+
      '@media(max-width:600px){.rgtg{top:auto;bottom:0;transform:translateX(-50%);width:100vw;border-radius:10px 10px 0 0;max-height:85vh;padding-bottom:max(12px,env(safe-area-inset-bottom))}}';
    var bufAtual=null, nomeAtual='', leitor=null, urlAtual='', libsAtuais=[];
    function tamanho(n){ return n>=1048576?(n/1048576).toFixed(1)+' MB':n>=1024?Math.round(n/1024)+' KB':n+' B'; }
    function pedeLib(lt){ var l=lt&&lt.campos.filter(function(c){ return /^_lib\d*$/.test(c.k)&&c.v; }).map(function(c){ return c.v; }); return l&&l.length&&(urlAtual||libsAtuais.length)?l:null; }
    // o arquivo e as bibliotecas que ele pede (e as que elas pedem), num .zip sem compress\u00e3o
    function baixaPac(bt){
      var pac=[{n:nomeAtual,d:new Uint8Array(bufAtual)}], ja={}; bt.disabled=true;
      function traz(lt,base){ var l=pedeLib(lt)||[]; return l.reduce(function(p,n){ return p.then(function(){
        var k=n.toLowerCase(); if(ja[k]) return; ja[k]=1;
        var loc=libsAtuais.filter(function(x){ return String(x.name).split(/[\\/]/).pop().toLowerCase()===k.split(/[\\/]/).pop(); })[0], u=loc?'':new URL(n.split('/').map(encodeURIComponent).join('/'),base).href;
        return (loc?Promise.resolve(loc.buf):fetch(u).then(function(r){ if(!r.ok) throw new Error('HTTP '+r.status); return r.arrayBuffer(); })).then(function(a){ pac.push({n:n,d:new Uint8Array(a)}); return T.ler(a,n); }).then(function(x){ return traz(x,u||base); });
      }); },Promise.resolve()); }
      traz(leitor,urlAtual).then(function(){ baixaArq(T.zip(pac),nomeAtual.replace(/\.[^.]+$/,'')+'.zip'); },function(e){ alert(L('N\u00e3o deu para baixar a biblioteca: ','Could not download the library: ')+(e&&e.message||e)); }).then(function(){ bt.disabled=false; });
    }
    // zip sem compress\u00e3o: [{n: nome, d: Uint8Array}]
    T.zip=function(l){
      var tab=[], out=[], dir=[], p=0; for(var i=0;i<256;i++){ var c=i; for(var j=0;j<8;j++) c=c&1?0xEDB88320^(c>>>1):c>>>1; tab[i]=c>>>0; }
      function n2(v){ return [v&255,v>>8&255]; } function n4(v){ return [v&255,v>>>8&255,v>>>16&255,v>>>24&255]; }
      l.forEach(function(x){ var c=0xFFFFFFFF, nm=utf(x.n.replace(/\\/g,'/')); for(var i=0;i<x.d.length;i++) c=tab[(c^x.d[i])&255]^(c>>>8); c=(c^0xFFFFFFFF)>>>0;
        var m=[].concat(n2(20),n2(0x800),n2(0),n4(0x5A210000),n4(c),n4(x.d.length),n4(x.d.length),n2(nm.length),n2(0));
        out.push(new Uint8Array([80,75,3,4].concat(m)),nm,x.d); dir.push(new Uint8Array([80,75,1,2,20,0].concat(m,n2(0),n2(0),n2(0),n4(0),n4(p))),nm); p+=30+nm.length+x.d.length; });
      var d=junta(dir); return junta(out.concat([d,new Uint8Array([80,75,5,6,0,0,0,0].concat(n2(l.length),n2(l.length),n4(d.length),n4(p),n2(0)))]));
    };
    function esc(s){ return String(s==null?'':s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;'); }
    T.fecha=function(){ if(T.el&&T.el.parentNode) T.el.parentNode.removeChild(T.el); };
    // url: o arquivo que está tocando; nome: o nome dele (para o arquivo baixado)
    // libs: as bibliotecas de um arquivo aberto do aparelho ([{name,buf}])
    T.abre=function(url,nome,rel,libs){
      if(!T.el){
        var st=document.createElement('style'); st.textContent=css; document.head.appendChild(st);
        T.el=document.createElement('div'); T.el.className='rgtg';
        T.el.addEventListener('click',function(e){ var b=e.target.closest('button'); if(!b) return; e.stopPropagation(); var a=b.getAttribute('data-a'); if(a==='x') T.fecha(); else if(a==='orig') baixaArq(bufAtual,nomeAtual); else if(a==='pac') baixaPac(b); else if(a==='editor'){ T.fecha(); rgTagsEditor(cfg.base); } else if(a==='baixa') baixa(); else if(a==='dur') baixaDur(); else if(a==='audio'){ T.fecha(); cfg.audio(); } });
        document.addEventListener('keydown',function(e){ if(e.key==='Escape'&&T.el&&T.el.parentNode){ e.stopPropagation(); T.fecha(); } },true);
        document.addEventListener('pointerdown',function(e){ if(T.el&&T.el.parentNode&&!T.el.contains(e.target)&&!(e.target.closest&&e.target.closest('.rtg-btn,#ct-tags,.rgr-pop'))) T.fecha(); },true);
      }
      (document.fullscreenElement||document.body).appendChild(T.el);
      nomeAtual=nome||'musica'; bufAtual=null; leitor=null; urlAtual=typeof url==='string'?url:''; libsAtuais=libs||[];
      T.el.innerHTML='<div class="rgtg-top"><span class="rgtg-tt">'+esc(nomeAtual)+'</span><button data-a="x">&#10005;</button></div><div class="rgtg-msg">'+esc(L('Lendo o arquivo...','Reading the file...'))+'</div>';
      (typeof url==='string'?fetch(url).then(function(r){ if(!r.ok) throw new Error('HTTP '+r.status); return r.arrayBuffer(); }):Promise.resolve(url)).then(function(a){ bufAtual=a; return T.ler(a,nomeAtual); }).then(function(lt){
        leitor=lt; var h='<div class="rgtg-top"><span class="rgtg-tt">'+esc(nomeAtual)+'</span><span class="rgtg-fmt">'+esc(lt.fmt)+'</span><button data-a="x">&#10005;</button></div>';
        // download em audio (MP3, M4A, OGG, Opus, FLAC, WAV, AIFF): o conversor, com a faixa como esta tocando
        if(cfg.audio) h+='<div class="rgtg-pe" style="justify-content:flex-start;margin:0 0 6px"><button class="ok" data-a="audio">'+esc(L('\u266b BAIXAR EM \u00c1UDIO (MP3, M4A, FLAC, WAV...)','\u266b DOWNLOAD AS AUDIO (MP3, M4A, FLAC, WAV...)'))+'</button></div><label>'+esc(L('O arquivo original','The original file'))+'</label>';
        // o arquivo como ele \u00e9, em qualquer formato, com ou sem tags
        h+='<div class="rgtg-pe" style="justify-content:flex-start;margin:0 0 6px"><button class="ok" data-a="orig">'+esc(L('\u2913 BAIXAR O ARQUIVO','\u2913 DOWNLOAD THE FILE')+' ('+(nomeAtual.split('.').pop()||'').toUpperCase()+', '+tamanho(bufAtual.byteLength)+')')+'</button>'+(pedeLib(lt)?'<button class="ok" data-a="pac">'+esc(L('\u2913 BAIXAR COM A BIBLIOTECA (.ZIP)','\u2913 DOWNLOAD WITH ITS LIBRARY (.ZIP)'))+'</button>':'')+'</div>'+(pedeLib(lt)?'<div class="rgtg-msg" style="margin:0 0 6px">'+esc(L('Este arquivo s\u00f3 toca junto com a biblioteca dele: ','This file only plays together with its library: ')+pedeLib(lt).join(', '))+'</div>':'');
        if(lt.capa) h+='<img alt="" style="display:block;max-width:150px;max-height:150px;margin:6px 0;border-radius:4px" src="'+URL.createObjectURL(new Blob([lt.capa.dados],{type:lt.capa.mime}))+'">';
        if(!lt.campos.length) h+='<div class="rgtg-msg">'+esc(L('Este formato n\u00e3o guarda informa\u00e7\u00f5es (tags) dentro do arquivo.','This format does not store information (tags) inside the file.'))+'</div>';
        lt.campos.forEach(function(c,i){
          h+='<label>'+esc(c.label)+(c.max?' <span style="opacity:.6">('+L('at\u00e9 ','up to ')+c.max+')</span>':'')+'</label>';
          if(c.edit&&lt.grava) h+=c.multi?'<textarea data-i="'+i+'">'+esc(c.v)+'</textarea>':'<input data-i="'+i+'" value="'+esc(c.v)+'"'+(c.max?' maxlength="'+c.max+'"':'')+'>';
          else h+='<div class="ro">'+(esc(c.v)||'<span style="opacity:.4">\u2014</span>')+'</div>';
        });
        if(lt.grava) h+='<div class="rgtg-pe"><button class="ok" data-a="baixa">'+esc(L('\u2913 BAIXAR COM AS TAGS','\u2913 DOWNLOAD WITH THE TAGS'))+'</button></div><div class="rgtg-msg">'+esc(L('O arquivo original n\u00e3o muda: sai um arquivo novo, com as tags que est\u00e3o aqui.','The original file does not change: you get a new file with the tags shown here.'))+'</div>';
        if(cfg.base) h+='<div class="rgtg-pe" style="justify-content:flex-start"><button data-a="editor">'+esc(L('\u270e EDITOR DE TAGS (ARQUIVOS DO APARELHO)','\u270e TAG EDITOR (FILES ON YOUR DEVICE)'))+'</button></div>';
        T.el.innerHTML=h;
        return duracoes(rel).then(function(ds){ secaoDur(lt,ds); });
      }).catch(function(e){ T.el.querySelector('.rgtg-msg').textContent=L('N\u00e3o deu para ler o arquivo: ','Could not read the file: ')+(e&&e.message||e); });
    };
    // ── seção das durações: o loop que o player achou vai para dentro do arquivo (ou para um .m3u) ──
    var dursAtuais=[];
    function secaoDur(lt,ds){
      dursAtuais=ds; if(!ds.length) return;
      var f=lt.fmt, tipo=/^NSFe/.test(f)?'nsfe':(/^NSF/.test(f)?'nsf':(f==='SAP'?'sap':(/^GBS/.test(f)?'GBS':(f==='KSS'?'KSS':(f==='AY'?'AY':(/^[PR]SID/.test(f)?'sid':''))))));
      if(!tipo) return;
      var linhas=ds.map(function(d){ var n=(tipo==='KSS'||tipo==='sid')?d.sub:d.sub+1;
        return (L('Faixa ','Track ')+n)+(d.label?' \u00b7 '+d.label:'')+': '+(d.loop?L('introdu\u00e7\u00e3o ','intro ')+mmss(d.intro).replace(/\.\d+$/,'')+' + loop '+mmss(d.loop).replace(/\.\d+$/,''):(d.fim?L('termina em ','ends at ')+mmss(d.fim).replace(/\.\d+$/,''):(d.ms?mmss(d.ms).replace(/\.\d+$/,''):'?'))); });
      var bt={nsf:L('\u2913 BAIXAR COMO NSFe COM AS DURA\u00c7\u00d5ES','\u2913 DOWNLOAD AS NSFe WITH THE LENGTHS'),nsfe:L('\u2913 BAIXAR NSFe COM AS DURA\u00c7\u00d5ES','\u2913 DOWNLOAD NSFe WITH THE LENGTHS'),sap:L('\u2913 BAIXAR SAP COM AS DURA\u00c7\u00d5ES','\u2913 DOWNLOAD SAP WITH THE LENGTHS')}[tipo]||(tipo!=='sid'?L('\u2913 BAIXAR .M3U COM AS DURA\u00c7\u00d5ES','\u2913 DOWNLOAD .M3U WITH THE LENGTHS'):'');
      var exp={nsf:L('O NSF n\u00e3o guarda dura\u00e7\u00e3o: o NSFe \u00e9 o mesmo NSF com nomes, dura\u00e7\u00f5es e fade de cada faixa (Game Music Emu, NSFPlay, foobar2000, NotSo Fatso...).','NSF has no lengths: NSFe is the same NSF with names, lengths and fade for each track (Game Music Emu, NSFPlay, foobar2000, NotSo Fatso...).'),
        nsfe:L('As dura\u00e7\u00f5es e o fade de cada faixa ficam nas tags time e fade do NSFe.','Each track\u2019s length and fade go into the NSFe time and fade tags.'),
        sap:L('As dura\u00e7\u00f5es v\u00e3o nas linhas TIME do SAP (com LOOP quando a m\u00fasica repete).','Lengths go into the SAP TIME lines (with LOOP when the music repeats).'),
        sid:L('O SID n\u00e3o guarda dura\u00e7\u00e3o no arquivo: os players usam o banco Songlengths da HVSC.','SID files have no lengths inside: players use the HVSC Songlengths database.')}[tipo]||
        L('Este formato n\u00e3o guarda dura\u00e7\u00e3o no arquivo: o .m3u ao lado dele (mesma pasta) leva os nomes e as dura\u00e7\u00f5es (NEZplug, Game Music Emu, foobar2000...).','This format has no lengths inside: an .m3u next to it (same folder) carries names and lengths (NEZplug, Game Music Emu, foobar2000...).');
      var d=document.createElement('div');
      d.innerHTML='<label>'+esc(L('Dura\u00e7\u00f5es pelo loop que o player achou','Lengths from the loop the player found'))+'</label><div class="ro">'+esc(linhas.join('\n'))+'</div>'+
        (bt?'<div class="rgtg-pe" style="align-items:center;justify-content:flex-start;font-size:10px;letter-spacing:1px">'+esc(L('VOLTAS','LOOPS'))+' <input data-d="v" type="number" min="1" max="9" value="2" style="width:56px"> FADE (s) <input data-d="f" type="number" min="0" max="30" value="5" style="width:56px"><span style="flex:1"></span><button class="ok" data-a="dur">'+esc(bt)+'</button></div>':'')+
        '<div class="rgtg-msg">'+esc(exp)+'</div>';
      T.el.appendChild(d);
      T.el._dur={tipo:tipo,lt:lt};
    }
    function baixaArq(dados,nome){
      var a=document.createElement('a'); a.href=URL.createObjectURL(new Blob([dados],{type:'application/octet-stream'})); a.download=nome;
      document.body.appendChild(a); a.click(); setTimeout(function(){ URL.revokeObjectURL(a.href); a.remove(); },2000);
    }
    function baixaDur(){
      var x=T.el._dur; if(!x||!bufAtual) return;
      var voltas=Math.max(1,Math.min(9,+(T.el.querySelector('[data-d=v]')||{}).value||2)), fade=Math.max(0,Math.min(30,+(T.el.querySelector('[data-d=f]')||{}).value||0))*1000;
      var vs={}; T.el.querySelectorAll('[data-i]').forEach(function(e){ vs[x.lt.campos[+e.getAttribute('data-i')].k]=e.value; });
      x.lt.campos.forEach(function(c){ if(!(c.k in vs)) vs[c.k]=c.v; });
      Promise.resolve(T.ler(bufAtual,nomeAtual)).then(function(){
        var b=new Uint8Array(bufAtual), base=nomeAtual.replace(/\.[^.]+$/,'');
        if(x.tipo==='nsf'){ var n=x.lt.grava?x.lt.grava(vs):b; baixaArq(nsfParaNsfe(n,vs,dursAtuais,voltas,fade),base+'.nsfe'); }
        else if(x.tipo==='nsfe') baixaArq(nsfeComTempos(b,dursAtuais,voltas,fade),nomeAtual);
        else if(x.tipo==='sap') baixaArq(sapComTempos(b,dursAtuais,voltas,fade),nomeAtual);
        else baixaArq(m3u(nomeAtual,x.tipo,dursAtuais,voltas,fade),base+'.m3u');
      });
    }
    function baixa(){
      if(!leitor||!leitor.grava) return;
      var vs={}; T.el.querySelectorAll('[data-i]').forEach(function(x){ vs[leitor.campos[+x.getAttribute('data-i')].k]=x.value; });
      leitor.campos.forEach(function(c){ if(!(c.k in vs)) vs[c.k]=c.v; });
      Promise.resolve(leitor.grava(vs)).then(function(n){
        var a=document.createElement('a'); a.href=URL.createObjectURL(new Blob([n],{type:'application/octet-stream'})); a.download=nomeAtual;
        document.body.appendChild(a); a.click(); setTimeout(function(){ URL.revokeObjectURL(a.href); a.remove(); },2000);
      });
    }
    return T;
  }

  // ── Arquivos do aparelho para o editor: abrir (soltos ou uma pasta inteira), ler e gravar no próprio arquivo ──
  // Quem abre é sempre a janela de fora (o player ou a página do editor), porque o navegador não deixa um quadro de outro site.
  var MUS = /\.(vgm|vgz|spc|sid|nsf|nsfe|gbs|sap|s98|mod|xm|it|s3m|ay|mdx|(mini)?(psf2?|gsf|2sf|usf|ssf|dsf|snsf|qsf|ncsf)|mp3|mp2|mpga|aac|flac|ogg|oga|opus|spx|m4a|m4b|mp4|wav|wave|aif|aiff|aifc|wma|asf|ape|wv|mpc|mp\+|tak|tta|ofr)$/i;
  function rgTagsArquivos() {
    var T = null, l = [], F = {}, MAX = 5000;
    try { T = (window.top && window.top.__TAURI__) || window.__TAURI__; } catch (e) { T = window.__TAURI__; }
    function grava(h) { return h ? h.rgCaminho ? !/^saf:/.test(h.rgCaminho) : !!h.createWritable : false; }
    function poe(x) { x.id = l.length; l.push(x); return { id: x.id, nome: x.nome, pasta: x.pasta || '', grava: grava(x.h) }; }
    function anda(d, pasta, o) {
      var it = d.values(), subs = [];
      return (function um() { return it.next().then(function (r) {
        if (r.done) return; var e = r.value; if (o.length < MAX && e.name.charAt(0) !== '.') { if (e.kind === 'directory') subs.push(e); else if (MUS.test(e.name)) o.push(poe({ nome: e.name, pasta: pasta, h: e })); } return um();
      }); })().then(function () { return subs.reduce(function (p, s) { return p.then(function () { if (o.length < MAX) return anda(s, pasta + '/' + s.name, o); }); }, Promise.resolve()); });
    }
    function entrada(pasta) {   // navegador sem o seletor novo (Firefox, celular): abre para ler e o resultado vai como download
      return new Promise(function (ok) { var i = document.createElement('input'); i.type = 'file'; i.multiple = true; if (pasta) i.webkitdirectory = true; i.style.display = 'none'; document.body.appendChild(i);
        i.onchange = function () { ok(F.solta(i.files)); i.remove(); }; i.oncancel = function () { ok([]); i.remove(); }; i.click(); });
    }
    F.solta = function (fs) { return Array.prototype.filter.call(fs, function (f) { return MUS.test(f.name); }).slice(0, MAX).map(function (f) { return poe({ nome: f.name, pasta: (f.webkitRelativePath || '').split('/').slice(0, -1).join('/'), f: f }); }); };
    // arrastado para a janela: com o arquivo de verdade quando o navegador deixa (aí grava nele), senão só para ler
    F.soltou = function (dt) {
      var fs = Array.prototype.slice.call(dt.files || []), hs = Array.prototype.map.call(dt.items || [], function (i) { return i.kind === 'file' && i.getAsFileSystemHandle ? i.getAsFileSystemHandle().catch(function () { return null; }) : null; });
      return Promise.all(hs).then(function (v) {
        v = v.filter(Boolean); if (!v.length) return F.solta(fs); var o = [];
        return v.reduce(function (p, h) { return p.then(function () { if (h.kind === 'directory') return anda(h, h.name, o); if (MUS.test(h.name)) o.push(poe({ nome: h.name, h: h })); }); }, Promise.resolve()).then(function () { return o; });
      });
    };
    // x: {nome, h (arquivo do aparelho) | buf}
    F.poe = function (x) { return poe(x); };
    F.abre = function (pasta) {
      var p;
      if (pasta && window.showDirectoryPicker) p = window.showDirectoryPicker({ mode: 'readwrite' }).then(function (d) { var o = []; return anda(d, d.name, o).then(function () { o.sort(function (a, b) { return (a.pasta + '/' + a.nome).localeCompare(b.pasta + '/' + b.nome, 'pt-BR', { numeric: true }); }); return o; }); });
      else if (!pasta && window.showOpenFilePicker) p = window.showOpenFilePicker({ multiple: true }).then(function (hs) { return hs.filter(function (h) { return MUS.test(h.name); }).map(function (h) { return poe({ nome: h.name, h: h }); }); });
      else return entrada(pasta);
      return p.catch(function (e) { if (e && e.name === 'AbortError') return []; throw e; });
    };
    F.le = function (id) { var x = l[id]; if (!x) return Promise.reject(new Error('arquivo')); return x.buf ? Promise.resolve(x.buf.slice(0)) : (x.f ? Promise.resolve(x.f) : x.h.getFile()).then(function (f) { return f.arrayBuffer(); }); };
    F.grava = function (id, buf) {
      var x = l[id], h = x && x.h; if (!grava(h)) return Promise.reject(new Error('sem gravar'));
      if (h.rgCaminho) return T.core.invoke('salvar_arquivo', new Uint8Array(buf), { headers: { 'rg-nome': encodeURIComponent(x.nome), 'rg-caminho': encodeURIComponent(h.rgCaminho) } }).then(function () {}, function (e) { throw new Error(String(e)); });
      return Promise.resolve(h.requestPermission ? h.requestPermission({ mode: 'readwrite' }) : 'granted').then(function (p) { if (p !== 'granted') throw new Error(rgT('o navegador não deixou gravar', 'the browser did not allow saving')); return h.createWritable(); })
        .then(function (w) { return w.write(buf).then(function () { return w.close(); }, function (e) { return Promise.resolve(w.abort && w.abort()).catch(function () {}).then(function () { throw e; }); }); });
    };
    return F;
  }

  // ── a janela do editor por cima do player; itens (opcional): [{nome, h | buf}] já abertos ──
  var ED = null;
  function rgTagsEditor(base, itens) {
    if (!ED) {
      ED = { F: rgTagsArquivos(), pronto: false, fila: [] };
      ED.ov = document.createElement('div'); ED.ov.style.cssText = 'position:fixed;left:0;top:0;right:0;bottom:0;z-index:100009;background:rgba(0,0,0,.65);display:flex;padding:3vh 3vw';
      if (window.matchMedia && matchMedia('(max-width:700px)').matches) ED.ov.style.padding = '0';
      ED.fr = document.createElement('iframe'); ED.fr.src = base + 'tags.html?v=1&dentro=1&lang=' + (window.rgI18n && window.rgI18n.lang || 'pt');
      ED.fr.style.cssText = 'flex:1;border:1px solid #1f4a1f;border-radius:10px;background:#050a05;min-width:0'; ED.ov.appendChild(ED.fr);
      ED.manda = function (m, tr) { if (ED.pronto) ED.fr.contentWindow.postMessage(m, '*', tr || []); else ED.fila.push(m); };
      window.addEventListener('message', function (e) {
        if (e.source !== ED.fr.contentWindow || !e.data || typeof e.data.type !== 'string') return; var d = e.data;
        if (d.type === 'rg-tags-pronto') { ED.pronto = true; ED.fila.splice(0).forEach(function (m) { ED.manda(m); }); }
        else if (d.type === 'rg-tags-fecha') ED.ov.style.display = 'none';
        else if (d.type === 'rg-tags-pede' && /^(abre|le|grava)$/.test(d.f)) Promise.resolve().then(function () { return ED.F[d.f].apply(null, d.a); }).then(function (r) { ED.manda({ type: 'rg-tags-resp', n: d.n, r: r }, r instanceof ArrayBuffer ? [r] : []); }, function (x) { ED.manda({ type: 'rg-tags-resp', n: d.n, erro: String(x && x.message || x) }); });
      });
    }
    var dono = document.fullscreenElement || document.body; if (ED.ov.parentNode !== dono) { ED.pronto = false; dono.appendChild(ED.ov); }
    ED.ov.style.display = 'flex';
    if (itens && itens.length) ED.manda({ type: 'rg-tags-itens', itens: itens.map(ED.F.poe) });
    try { ED.fr.focus(); } catch (e) {}
  }
  window.rgTagsMake = rgTagsMake; window.rgTagsArquivos = rgTagsArquivos; window.rgTagsEditor = rgTagsEditor;
})();
